<?php

namespace App\Services\Exams;

use App\Enums\ContentStatus;
use App\Enums\ExamMode;
use App\Enums\MediaStatus;
use App\Enums\PublicationStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\QuestionGroup;
use App\Models\User;
use App\Services\QuestionBank\MediaAssetService;
use App\Services\QuestionBank\QuestionBankService;
use App\Services\QuestionBank\QuestionPayloadValidator;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * EX-06 publish validation and the publish transaction: numbering, freezing of every bank row the version uses,
 * content hash, and the switch of the set's current version. Messages are specific and actionable and are keyed by
 * the path of the offending element (`sections.0.parts.1.items.2`, `version`, `allowed_modes`, `config`).
 */
class ExamPublishService
{
    public function __construct(
        private readonly QuestionPayloadValidator $validator,
        private readonly QuestionBankService $bank,
        private readonly MediaAssetService $media,
        private readonly ExamAdminService $exams,
    ) {}

    /** @return array<string, list<string>> path => messages; empty when the version can be published */
    public function issues(ExamVersion $version): array
    {
        $this->exams->loadComposition($version);
        $set = $version->set;
        $issues = [];
        $add = function (string $path, string $message) use (&$issues): void {
            $issues[$path][] = $message;
        };

        $this->checkModesAndConfig($version, $set, $add);

        if ($version->sections->isEmpty()) {
            $add('version', 'The version has no sections. Add at least one section with a part and a question group.');
        }

        foreach ($version->sections as $i => $section) {
            $sectionName = 'Section '.($i + 1)." '{$section->title}' ({$section->skill->value})";
            $path = "sections.$i";
            if ($set->skill !== null && $section->skill !== $set->skill) {
                $add($path, "$sectionName does not match the exam set, which is limited to {$set->skill->value}.");
            }
            if ($section->parts->isEmpty()) {
                $add($path, "$sectionName is empty: add at least one part with a question group.");
            }
            if (($full = ExamConfig::fullAudioId($section->config)) !== null) {
                $asset = MediaAsset::query()->where('public_id', $full)->first();
                if ($asset === null) {
                    $add($path, "$sectionName: the full-test audio no longer exists.");
                } else {
                    $this->checkMedia($asset, "Full-test audio of $sectionName", $path, $add);
                }
            }
            $seenGroups = [];
            foreach ($section->parts as $j => $part) {
                $partName = "Part '{$part->label}' of $sectionName";
                $partPath = "$path.parts.$j";
                $this->checkPartPassage($section, $part, $set->module, $partName, $partPath, $add);
                if ($part->items->isEmpty()) {
                    $add($partPath, "$partName has no question groups.");
                }
                foreach ($part->items as $k => $item) {
                    $this->checkItem($item->group, $section, $part, $set->module, $partName, "$partPath.items.$k", $add);
                    if (isset($seenGroups[$item->group->id])) {
                        $add("$partPath.items.$k", "Group '{$item->group->title}' is used twice in $sectionName; question numbers would repeat.");
                    }
                    $seenGroups[$item->group->id] = true;
                }
            }
        }

        return $issues;
    }

    public function publish(ExamSet $set, ExamVersion $version, User $actor, ?Request $request = null): ExamVersion
    {
        return DB::transaction(function () use ($set, $version, $actor, $request) {
            $setRow = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            $row = ExamVersion::query()->lockForUpdate()->findOrFail($version->id);
            if ($row->status === PublicationStatus::PUBLISHED) {
                throw ApiProblemException::conflict('already_published', 'This version is already published.');
            }
            $this->exams->assertDraft($row);
            if ($setRow->status === PublicationStatus::ARCHIVED) {
                throw ApiProblemException::conflict('exam_set_archived', 'This exam set is archived. Restore it before publishing a version.');
            }

            $this->lockReferencedContent($row); // before any plain read: the validation below must see the locked state
            $issues = $this->issues($row);
            if ($issues) {
                throw ReasonedValidationException::reason('publish_validation_failed', $issues);
            }

            $numbers = ExamNumbering::assign($row);
            foreach ($numbers as $itemId => [$start, $end]) {
                ExamItem::query()->whereKey($itemId)->update(['number_start' => $start, 'number_end' => $end]);
            }

            $passageIds = [];
            $groupIds = [];
            foreach ($row->sections as $section) {
                foreach ($section->parts as $part) {
                    $passageIds[] = $part->passage_id;
                    foreach ($part->items as $item) {
                        $groupIds[] = $item->question_group_id;
                        $passageIds[] = $item->group->passage_id;
                    }
                }
            }
            $this->bank->freeze(array_values(array_unique(array_filter($passageIds))), array_values(array_unique($groupIds)));

            $row->forceFill([
                'status' => PublicationStatus::PUBLISHED->value,
                'published_at' => now(),
                'published_by' => $actor->id,
                'content_hash' => $this->contentHash($row, $numbers),
            ])->save();
            // A scheduled set that becomes visible counts as newly scheduled: "before" notices that already passed stay
            // out. A new version of an already visible set keeps its due notices.
            if ($setRow->status !== PublicationStatus::PUBLISHED && $setRow->scheduled_start_at !== null) {
                $setRow->forceFill(['schedule_changed_at' => now()]);
            }
            // first_published_at drives the catalog "new" label (ADR-018): set at the first publish, never reset.
            $setRow->forceFill(['current_version_id' => $row->id, 'status' => PublicationStatus::PUBLISHED->value]
                + ($setRow->first_published_at === null ? ['first_published_at' => now()] : []))->save();

            AuditLogger::recordFor('exam_version.published', $row, $actor, [
                'exam_set' => $setRow->public_id, 'version' => $row->version, 'content_hash' => $row->content_hash,
                'groups' => count(array_unique($groupIds)),
            ], request: $request, strict: true); // no publish without its audit row: a failed audit rolls everything back

            return $row;
        });
    }

    /**
     * Locks (FOR UPDATE) every group, passage and media asset the version reaches, so a concurrent edit, archive or
     * delete of that content waits for the publish and cannot invalidate what issues() just validated. Only LOCKING
     * reads are used here: under REPEATABLE READ a plain read would fix the snapshot before the locks are held.
     * Groups first, then passages, then media; each set in ascending id order.
     */
    private function lockReferencedContent(ExamVersion $version): void
    {
        $sectionIds = ExamSection::query()->where('exam_version_id', $version->id)->lockForUpdate()->pluck('id');
        $parts = ExamPart::query()->whereIn('exam_section_id', $sectionIds)->lockForUpdate()->get(['id', 'passage_id']);
        $groupIds = ExamItem::query()->whereIn('exam_part_id', $parts->pluck('id'))->lockForUpdate()->pluck('question_group_id');

        $groups = QuestionGroup::query()->whereIn('id', $groupIds->unique()->values())->orderBy('id')->lockForUpdate()->get(['id', 'passage_id', 'payload']);
        $passageIds = $parts->pluck('passage_id')->merge($groups->pluck('passage_id'))->filter()->unique()->sort()->values();
        $passages = Passage::query()->whereIn('id', $passageIds)->orderBy('id')->lockForUpdate()->get(['id', 'audio_asset_id']);

        $audioIds = $passages->pluck('audio_asset_id')->filter()->unique()->values();
        $imageIds = $groups->map(fn ($g) => $g->payload['image_asset_id'] ?? null)->filter()->unique()->values();
        MediaAsset::query()->where(fn ($q) => $q->whereIn('id', $audioIds)->orWhereIn('public_id', $imageIds))
            ->orderBy('id')->lockForUpdate()->get(['id']);
    }

    // ---------------------------------------------------------------------------------------------------------

    private function checkModesAndConfig(ExamVersion $version, ExamSet $set, callable $add): void
    {
        $modes = $version->allowed_modes ?? [];
        if ($modes === []) {
            $add('allowed_modes', 'No mode is allowed. Select at least one of FULL_MOCK, SKILL_TEST, PART_TEST.');
        }
        foreach ($modes as $mode) {
            if (ExamMode::tryFrom((string) $mode) === null) {
                $add('allowed_modes', "Unknown mode '$mode'.");
            }
        }
        if (in_array(ExamMode::FULL_MOCK->value, $modes, true)) {
            if ($set->skill !== null) {
                $add('allowed_modes', "Mode FULL_MOCK is not allowed: this set is limited to {$set->skill->value}. A full mock needs a set without a single skill.");
            }
            // ADR-018: a full mock contains exactly the skills served to learners (Listening + Reading).
            $served = array_map(fn (Skill $s) => $s->value, AttemptStartService::servedSkills());
            $present = $version->sections->map(fn ($s) => $s->skill->value)->all();
            $missing = array_values(array_diff($served, $present));
            if ($missing !== []) {
                $add('allowed_modes', 'Mode FULL_MOCK needs a section for every served skill; missing: '.implode(', ', $missing).'.');
            }
            $extra = array_values(array_unique(array_diff($present, $served)));
            if ($extra !== []) {
                $add('allowed_modes', 'Mode FULL_MOCK may only contain the served skills ('.implode(', ', $served).'); remove: '.implode(', ', $extra).'.');
            }
        }
        foreach (ExamConfig::validateVersionConfig($version->config) as $path => $messages) {
            foreach ($messages as $m) {
                $add($path, $m);
            }
        }
        foreach (array_keys($version->config ?? []) as $mode) {
            if (! in_array($mode, $modes, true)) {
                $add("config.$mode", "Configuration exists for $mode, which is not an allowed mode of this version.");
            }
        }
        foreach ($version->sections as $i => $section) {
            foreach (ExamConfig::validateOverrides($section->config, "sections.$i.config") as $path => $messages) {
                foreach ($messages as $m) {
                    $add($path, $m);
                }
            }
        }
    }

    private function checkPartPassage(ExamSection $section, ExamPart $part, $setModule, string $partName, string $path, callable $add): void
    {
        $passage = $part->passage;
        if ($section->skill === Skill::LISTENING) {
            if ($passage === null || $passage->audioAsset === null) {
                $add($path, "$partName has no audio. Bind a Listening passage that has an audio file.");
            }
        } elseif ($section->skill === Skill::READING && $passage === null) {
            $add($path, "$partName has no reading passage. Bind a Reading passage to the part.");
        }
        if ($passage === null) {
            return;
        }
        $name = "Passage '{$passage->title}'";
        if ($passage->skill !== $section->skill) {
            $add($path, "$name is a {$passage->skill->value} passage but the section is {$section->skill->value}.");
        }
        if ($passage->status !== ContentStatus::READY) {
            $add($path, "$name is {$passage->status->value}. Mark it READY before publishing.");
        }
        if ($section->skill === Skill::READING && trim(strip_tags((string) $passage->body)) === '') {
            $add($path, "$name has no text.");
        }
        if ($passage->original_content_confirmed_at === null) {
            $add($path, "$name has no original-content confirmation (QB-10). Confirm that it is original content.");
        }
        if (! $setModule->accepts($passage->module)) {
            $add($path, "$name is tagged {$passage->module->value}, which is not compatible with the exam set module {$setModule->value}.");
        }
        if ($passage->audioAsset !== null) {
            $this->checkMedia($passage->audioAsset, "Audio of $name", $path, $add);
        }
    }

    private function checkItem(QuestionGroup $group, ExamSection $section, ExamPart $part, $setModule, string $partName, string $path, callable $add): void
    {
        $name = "Group '{$group->title}' (revision {$group->revision}) in $partName";
        if ($group->skill !== $section->skill) {
            $add($path, "$name is a {$group->skill->value} group but the section is {$section->skill->value}.");
        }
        if ($group->status !== ContentStatus::READY) {
            $add($path, "$name is {$group->status->value}. Mark it READY before publishing.");
        }
        if ($group->passage_id !== null && $group->passage_id !== $part->passage_id) {
            $add($path, "$name belongs to a different passage than the one bound to the part.");
        }
        if ($group->original_content_confirmed_at === null) {
            $add($path, "$name has no original-content confirmation (QB-10). Confirm that it is original content.");
        }
        if (! $setModule->accepts($group->module)) {
            $add($path, "$name is tagged {$group->module->value}, which is not compatible with the exam set module {$setModule->value}.");
        }

        $group->loadMissing('questions');
        if ($group->questions->isEmpty()) {
            $add($path, "$name has no questions.");
        } else {
            $positions = $group->questions->pluck('position')->sort()->values()->all();
            if ($positions !== range(1, count($positions))) {
                $add($path, "$name has a gap in its question positions (".implode(', ', $positions).'), so numbering would skip a question.');
            }
        }
        foreach ($this->validator->issuesFor($group) as $message) {
            $add($path, "$name: $message");
        }

        $imageId = $group->payload['image_asset_id'] ?? null;
        if ($imageId !== null) {
            $asset = MediaAsset::query()->where('public_id', $imageId)->first();
            if ($asset === null) {
                $add($path, "$name references an image that no longer exists.");
            } else {
                $this->checkMedia($asset, "Image of $name", $path, $add);
            }
        }
    }

    private function checkMedia(MediaAsset $asset, string $label, string $path, callable $add): void
    {
        if ($asset->status !== MediaStatus::READY) {
            $add($path, "$label is {$asset->status->value}, not READY.");
        } elseif (! $this->media->fileExists($asset)) {
            $add($path, "$label is missing from storage. Upload it again.");
        }
        if ($asset->original_content_confirmed_at === null) {
            $add($path, "$label has no original-content confirmation (QB-10). Confirm that it is original content.");
        }
    }

    /** sha256 of the ordered composition (bank row ids, numbering) and the configuration. */
    private function contentHash(ExamVersion $version, array $numbers): string
    {
        $doc = [
            'allowed_modes' => $version->allowed_modes,
            'config' => $version->config,
            'sections' => $version->sections->map(fn ($s) => [
                'skill' => $s->skill->value, 'title' => $s->title, 'config' => $s->config,
                'parts' => $s->parts->map(fn ($p) => [
                    'label' => $p->label, 'passage' => $p->passage?->public_id, 'instruction' => $p->instruction,
                    'items' => $p->items->map(fn ($it) => [$it->group->public_id, $numbers[$it->id] ?? null])->all(),
                ])->all(),
            ])->all(),
        ];

        return hash('sha256', json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }
}
