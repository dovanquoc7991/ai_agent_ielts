<?php

namespace App\Services\Exams;

use App\Enums\ContentStatus;
use App\Enums\ExamMode;
use App\Enums\PublicationStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\Passage;
use App\Models\QuestionGroup;
use App\Models\User;
use App\Support\AuditLogger;
use App\Support\ImageSanitizer;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Exam sets, versions and their composition (sections, parts, items = references to bank rows, never copies).
 * A PUBLISHED or ARCHIVED version is immutable: every write goes through assertDraft(). Publishing lives in
 * ExamPublishService.
 */
class ExamAdminService
{
    // ---------------------------------------------------------------------------------------------------------
    // Sets
    // ---------------------------------------------------------------------------------------------------------

    public function createSet(array $data, User $actor, ?Request $request = null): ExamSet
    {
        $this->assertKindSkill($data['kind'], $data['skill'] ?? null);

        return DB::transaction(function () use ($data, $actor, $request) {
            $set = ExamSet::create([
                'slug' => $this->uniqueSlug($data['slug'] ?? null, $data['title']),
                'title' => trim(strip_tags($data['title'])),
                'kind' => $data['kind'],
                'skill' => $data['kind'] === ExamMode::FULL_MOCK->value ? null : $data['skill'],
                'module' => $data['module'],
                'status' => PublicationStatus::DRAFT->value,
                'created_by' => $actor->id,
            ]);
            ExamVersion::create([
                'exam_set_id' => $set->id, 'version' => 1, 'status' => PublicationStatus::DRAFT->value,
                'allowed_modes' => [$set->kind->value],
            ]);
            AuditLogger::recordFor('exam_set.created', $set, $actor, $this->snapSet($set), request: $request);

            return $set;
        });
    }

    public function updateSet(ExamSet $set, array $data, User $actor, ?Request $request = null): ExamSet
    {
        return DB::transaction(function () use ($set, $data, $actor, $request) {
            $row = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            $locked = $row->versions()->where('status', '!=', PublicationStatus::DRAFT->value)->exists();
            $structural = array_intersect_key($data, array_flip(['slug', 'kind', 'skill', 'module']));
            foreach ($structural as $key => $value) {
                if ($key === 'slug' && $value === null) {
                    continue; // slug: null means "unchanged", like an absent slug
                }
                $current = $row->{$key} instanceof \BackedEnum ? $row->{$key}->value : $row->{$key};
                if ($locked && $value !== $current) {
                    throw ApiProblemException::conflict('exam_set_locked', "The $key of an exam set cannot change once a version was published. Only the title can be edited.");
                }
            }
            $before = $this->snapSet($row);
            $kind = $data['kind'] ?? $row->kind->value;
            // A full mock has no skill, so turning a set into one without sending `skill` is unambiguous: it is cleared.
            // The other direction (FULL_MOCK to PART_TEST/SKILL_TEST) must name the skill: 422 from assertKindSkill.
            $skill = array_key_exists('skill', $data) ? $data['skill'] : ($kind === ExamMode::FULL_MOCK->value ? null : $row->skill?->value);
            $this->assertKindSkill($kind, $skill);

            if (isset($data['title'])) {
                $row->title = trim(strip_tags($data['title']));
            }
            if (! $locked) {
                if (isset($data['slug']) && $data['slug'] !== $row->slug) {
                    $row->slug = $this->uniqueSlug($data['slug'], $row->title, $row->id);
                }
                $row->kind = $kind;
                $row->skill = $kind === ExamMode::FULL_MOCK->value ? null : $skill;
                $row->module = $data['module'] ?? $row->module->value;
            }
            if ($row->isDirty()) {
                $row->save();
                AuditLogger::recordFor('exam_set.updated', $row, $actor, $this->snapSet($row), $before, $request);
            }

            return $row;
        });
    }

    public function deleteSet(ExamSet $set, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($set, $actor, $request) {
            $row = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            if ($row->versions()->where('status', '!=', PublicationStatus::DRAFT->value)->exists()) {
                throw ApiProblemException::conflict('exam_set_published', 'An exam set with a published version cannot be deleted. Archive it instead.');
            }
            $before = $this->snapSet($row);
            $row->versions()->get()->each(fn (ExamVersion $v) => $v->delete()); // draft composition cascades
            $row->delete();
            AuditLogger::recordFor('exam_set.deleted', $row, $actor, [], $before, $request);
        });
    }

    public function archiveSet(ExamSet $set, User $actor, ?Request $request = null): ExamSet
    {
        return $this->setStatus($set, PublicationStatus::ARCHIVED, $actor, $request, 'archived');
    }

    public function restoreSet(ExamSet $set, User $actor, ?Request $request = null): ExamSet
    {
        return $this->setStatus($set, null, $actor, $request, 'restored');
    }

    private function setStatus(ExamSet $set, ?PublicationStatus $to, User $actor, ?Request $request, string $verb): ExamSet
    {
        return DB::transaction(function () use ($set, $to, $actor, $request, $verb) {
            $row = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            $archiving = $to === PublicationStatus::ARCHIVED;
            if ($archiving === ($row->status === PublicationStatus::ARCHIVED)) {
                return $row; // idempotent
            }
            $to ??= $row->current_version_id !== null ? PublicationStatus::PUBLISHED : PublicationStatus::DRAFT;
            $before = $row->status->value;
            // Restoring to PUBLISHED makes a scheduled set visible again (same rule as ExamPublishService).
            if ($to === PublicationStatus::PUBLISHED && $row->scheduled_start_at !== null) {
                $row->forceFill(['schedule_changed_at' => now()]);
            }
            $row->forceFill(['status' => $to->value])->save();
            AuditLogger::recordFor("exam_set.$verb", $row, $actor, ['status' => $to->value], ['status' => $before], $request);

            return $row;
        });
    }

    // ---------------------------------------------------------------------------------------------------------
    // Thumbnails (ADR-018): non-sensitive cover art on the public disk under a random name, re-encoded by
    // ImageSanitizer (PNG/JPEG only). Catalog metadata, so allowed in every status.
    // ---------------------------------------------------------------------------------------------------------

    public const THUMBNAIL_DIR = 'exam-thumbnails';

    public const THUMBNAIL_MAX_KB = 2048;

    /** Absolute public URL of a stored thumbnail (same scheme as LogoService::url). */
    public static function thumbnailUrl(?string $path): ?string
    {
        return $path ? url('storage/'.ltrim($path, '/')) : null;
    }

    public function setThumbnail(ExamSet $set, UploadedFile $file, User $actor, ?Request $request = null): ExamSet
    {
        $clean = app(ImageSanitizer::class)->sanitize($file, 'thumbnail', self::THUMBNAIL_MAX_KB, 64, 4096);
        $name = self::THUMBNAIL_DIR.'/'.$set->public_id.'-'.bin2hex(random_bytes(16)).'.'.$clean['ext'];
        $disk = Storage::disk('public');
        if (! $disk->put($name, $clean['data'], 'public')) {
            throw new \RuntimeException('The exam thumbnail could not be stored.');
        }

        try {
            [$row, $old] = DB::transaction(function () use ($set, $name, $actor, $request) {
                $row = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
                $old = $row->thumbnail_path;
                $row->forceFill(['thumbnail_path' => $name])->save();
                AuditLogger::recordFor('exam_set.thumbnail_updated', $row, $actor, ['thumbnail_path' => $name], ['thumbnail_path' => $old], $request);

                return [$row, $old];
            });
        } catch (\Throwable $e) {
            $disk->delete($name); // the row never pointed at it

            throw $e;
        }
        $this->deleteOwnThumbnail($row, $old, $name);

        return $row;
    }

    public function removeThumbnail(ExamSet $set, User $actor, ?Request $request = null): ExamSet
    {
        [$row, $old] = DB::transaction(function () use ($set, $actor, $request) {
            $row = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            $old = $row->thumbnail_path;
            if ($old !== null) {
                $row->forceFill(['thumbnail_path' => null])->save();
                AuditLogger::recordFor('exam_set.thumbnail_removed', $row, $actor, ['thumbnail_path' => null], ['thumbnail_path' => $old], $request);
            }

            return [$row, $old];
        });
        $this->deleteOwnThumbnail($row, $old, null);

        return $row;
    }

    /** After commit: only a file this service wrote for THIS set (exam-thumbnails/{public_id}-{32 hex}.png|jpg) is deleted. */
    private function deleteOwnThumbnail(ExamSet $set, ?string $path, ?string $keep): void
    {
        $pattern = '#^'.self::THUMBNAIL_DIR.'/'.preg_quote($set->public_id, '#').'-[a-f0-9]{32}\.(png|jpg)$#';
        if ($path && $path !== $keep && preg_match($pattern, $path)) {
            Storage::disk('public')->delete($path);
        }
    }

    // ---------------------------------------------------------------------------------------------------------
    // Versions
    // ---------------------------------------------------------------------------------------------------------

    public function findVersion(ExamSet $set, int $version): ExamVersion
    {
        return $set->versions()->where('version', $version)->firstOrFail();
    }

    /** New DRAFT version cloned from the latest PUBLISHED one (else the latest version, else empty). */
    public function createDraftVersion(ExamSet $set, User $actor, ?Request $request = null): ExamVersion
    {
        return DB::transaction(function () use ($set, $actor, $request) {
            $row = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            if ($row->versions()->where('status', PublicationStatus::DRAFT->value)->exists()) {
                throw ApiProblemException::conflict('draft_exists', 'This exam set already has a draft version. Finish or delete it before creating another.');
            }
            $source = $row->versions()->where('status', PublicationStatus::PUBLISHED->value)->latest('version')->first()
                ?? $row->versions()->latest('version')->first();

            $version = ExamVersion::create([
                'exam_set_id' => $row->id,
                'version' => ((int) $row->versions()->max('version')) + 1,
                'status' => PublicationStatus::DRAFT->value,
                'config' => $source?->config,
                'allowed_modes' => $source?->allowed_modes ?? [$row->kind->value],
            ]);
            if ($source !== null) {
                $this->cloneComposition($source, $version);
            }
            AuditLogger::recordFor('exam_version.created', $version, $actor, ['exam_set' => $row->public_id, 'version' => $version->version, 'cloned_from' => $source?->version], request: $request);

            return $version;
        });
    }

    /**
     * Updates a DRAFT version. `sections`, when present, REPLACES the whole composition (array order = position);
     * every id is a bank public_id and rows are referenced, never copied.
     */
    public function updateVersion(ExamSet $set, ExamVersion $version, array $data, User $actor, ?Request $request = null): ExamVersion
    {
        return DB::transaction(function () use ($set, $version, $data, $actor, $request) {
            $row = ExamVersion::query()->lockForUpdate()->findOrFail($version->id);
            $this->assertDraft($row);

            $errors = [];
            if (array_key_exists('config', $data)) {
                $errors += ExamConfig::validateVersionConfig($data['config']);
            }
            $sections = null;
            if (array_key_exists('sections', $data)) {
                [$sections, $compositionErrors] = $this->resolveComposition($data['sections']);
                $errors += $compositionErrors;
            }
            if ($errors) {
                throw ValidationException::withMessages($errors);
            }

            if (array_key_exists('allowed_modes', $data)) {
                $row->allowed_modes = array_values(array_unique($data['allowed_modes']));
            }
            if (array_key_exists('config', $data)) {
                $row->config = $data['config'] === [] ? null : $data['config'];
            }
            if (array_key_exists('notes', $data)) {
                $row->notes = $data['notes'] === null ? null : trim(strip_tags($data['notes']));
            }
            $row->save();
            if ($sections !== null) {
                $row->sections()->delete(); // parts and items cascade
                $this->writeComposition($row, $sections);
            }
            AuditLogger::recordFor('exam_version.updated', $row, $actor, ['exam_set' => $set->public_id, 'version' => $row->version, 'composition_replaced' => $sections !== null], request: $request);

            return $row;
        });
    }

    public function deleteVersion(ExamSet $set, ExamVersion $version, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($set, $version, $actor, $request) {
            $row = ExamVersion::query()->lockForUpdate()->findOrFail($version->id);
            $this->assertDraft($row);
            $row->delete();
            AuditLogger::recordFor('exam_version.deleted', $row, $actor, [], ['exam_set' => $set->public_id, 'version' => $row->version], $request);
        });
    }

    /**
     * PUBLISHED -> ARCHIVED (the only change a published version accepts). When it was the set's current version the
     * pointer moves to the newest remaining PUBLISHED version; with none left the set itself becomes ARCHIVED.
     */
    public function archiveVersion(ExamSet $set, ExamVersion $version, User $actor, ?Request $request = null): ExamVersion
    {
        return DB::transaction(function () use ($set, $version, $actor, $request) {
            $setRow = ExamSet::query()->lockForUpdate()->findOrFail($set->id);
            $row = ExamVersion::query()->lockForUpdate()->findOrFail($version->id);
            if ($row->status === PublicationStatus::ARCHIVED) {
                return $row;
            }
            if ($row->status !== PublicationStatus::PUBLISHED) {
                throw ApiProblemException::conflict('version_not_published', 'Only a published version can be archived. Delete a draft version instead.');
            }
            $row->forceFill(['status' => PublicationStatus::ARCHIVED->value])->save();

            if ($setRow->current_version_id === $row->id) {
                $next = $setRow->versions()->where('status', PublicationStatus::PUBLISHED->value)->latest('version')->first();
                $setRow->forceFill([
                    'current_version_id' => $next?->id,
                    'status' => $next === null ? PublicationStatus::ARCHIVED->value : $setRow->status->value,
                ])->save();
            }
            AuditLogger::recordFor('exam_version.archived', $row, $actor, ['exam_set' => $setRow->public_id, 'version' => $row->version, 'current_version' => $setRow->current_version_id], request: $request);

            return $row;
        });
    }

    public function assertDraft(ExamVersion $version): void
    {
        if (! $version->isDraft()) {
            throw ApiProblemException::conflict('version_immutable', 'Published and archived versions are immutable. Create a new draft version to change this exam.');
        }
    }

    /** Eager-loads everything the resources, numbering and publish validation need. */
    public function loadComposition(ExamVersion $version): ExamVersion
    {
        return $version->load([
            'set',
            'sections.parts.passage.audioAsset',
            'sections.parts.items.group' => fn ($q) => $q->withCount('questions')->with(['passage.audioAsset']),
        ]);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Composition
    // ---------------------------------------------------------------------------------------------------------

    /**
     * Resolves public ids to rows and checks what can be checked while drafting (existence, archived, skill
     * compatibility). The full EX-06 check runs at publish.
     *
     * @return array{0: list<array<string, mixed>>, 1: array<string, list<string>>} [resolved sections, errors]
     */
    private function resolveComposition(array $sections): array
    {
        $passageIds = [];
        $groupIds = [];
        foreach ($sections as $section) {
            foreach ($section['parts'] ?? [] as $part) {
                if (! empty($part['passage_id'])) {
                    $passageIds[] = $part['passage_id'];
                }
                foreach ($part['items'] ?? [] as $item) {
                    $groupIds[] = $item['question_group_id'];
                }
            }
        }
        $passages = Passage::query()->whereIn('public_id', $passageIds)->get()->keyBy('public_id');
        $groups = QuestionGroup::query()->whereIn('public_id', $groupIds)->get()->keyBy('public_id');

        $errors = [];
        $resolved = [];
        foreach (array_values($sections) as $i => $section) {
            $skill = Skill::from($section['skill']);
            $parts = [];
            foreach (array_values($section['parts'] ?? []) as $j => $part) {
                $passage = null;
                if (! empty($part['passage_id'])) {
                    $passage = $passages[$part['passage_id']] ?? null;
                    $at = "sections.$i.parts.$j.passage_id";
                    if ($passage === null) {
                        $errors[$at][] = 'The passage does not exist.';
                    } elseif ($passage->status === ContentStatus::ARCHIVED) {
                        $errors[$at][] = "Passage '{$passage->title}' is archived.";
                    } elseif (in_array($skill, [Skill::WRITING, Skill::SPEAKING], true)) {
                        $errors[$at][] = 'Writing and Speaking parts have no passage.';
                    } elseif ($passage->skill !== $skill) {
                        $errors[$at][] = "Passage '{$passage->title}' is a {$passage->skill->value} passage but the section is {$skill->value}.";
                    }
                }
                $items = [];
                foreach (array_values($part['items'] ?? []) as $k => $item) {
                    $group = $groups[$item['question_group_id']] ?? null;
                    $at = "sections.$i.parts.$j.items.$k.question_group_id";
                    if ($group === null) {
                        $errors[$at][] = 'The question group does not exist.';
                    } elseif ($group->status === ContentStatus::ARCHIVED) {
                        $errors[$at][] = "Question group '{$group->title}' is archived.";
                    } elseif ($group->skill !== $skill) {
                        $errors[$at][] = "Question group '{$group->title}' is a {$group->skill->value} group but the section is {$skill->value}.";
                    }
                    $items[] = $group?->id;
                }
                $parts[] = ['label' => trim(strip_tags($part['label'])), 'passage_id' => $passage?->id,
                    'instruction' => isset($part['instruction']) ? trim(strip_tags($part['instruction'])) : null, 'items' => $items];
            }
            $resolved[] = ['skill' => $skill->value, 'title' => trim(strip_tags($section['title'])), 'config' => $section['config'] ?? null, 'parts' => $parts];
            if (isset($section['config'])) {
                $errors += ExamConfig::validateOverrides($section['config'], "sections.$i.config");
            }
        }

        return [$resolved, $errors];
    }

    /** @param  list<array<string, mixed>>  $sections */
    private function writeComposition(ExamVersion $version, array $sections): void
    {
        foreach ($sections as $i => $section) {
            $sectionRow = ExamSection::create([
                'exam_version_id' => $version->id, 'skill' => $section['skill'], 'position' => $i + 1,
                'title' => $section['title'], 'config' => $section['config'] === [] ? null : $section['config'],
            ]);
            foreach ($section['parts'] as $j => $part) {
                $partRow = ExamPart::create([
                    'exam_section_id' => $sectionRow->id, 'position' => $j + 1, 'label' => $part['label'],
                    'passage_id' => $part['passage_id'], 'instruction' => $part['instruction'],
                ]);
                foreach ($part['items'] as $k => $groupId) {
                    ExamItem::create(['exam_part_id' => $partRow->id, 'position' => $k + 1, 'question_group_id' => $groupId]);
                }
            }
        }
    }

    /** Copies the structure (not the bank rows, not the computed numbers) of one version into another. */
    private function cloneComposition(ExamVersion $from, ExamVersion $to): void
    {
        $from->load('sections.parts.items');
        $sections = $from->sections->map(fn ($s) => [
            'skill' => $s->skill->value, 'title' => $s->title, 'config' => $s->config,
            'parts' => $s->parts->map(fn ($p) => [
                'label' => $p->label, 'passage_id' => $p->passage_id, 'instruction' => $p->instruction,
                'items' => $p->items->pluck('question_group_id')->all(),
            ])->all(),
        ])->all();
        $this->writeComposition($to, $sections);
    }

    // ---------------------------------------------------------------------------------------------------------

    private function assertKindSkill(string $kind, ?string $skill): void
    {
        if ($kind === ExamMode::FULL_MOCK->value && $skill !== null) {
            throw ValidationException::withMessages(['skill' => ['A full mock covers every skill: leave skill empty.']]);
        }
        if ($kind !== ExamMode::FULL_MOCK->value && $skill === null) {
            throw ValidationException::withMessages(['skill' => ['skill is required for SKILL_TEST and PART_TEST sets: choose the skill this set is limited to.']]);
        }
    }

    private function uniqueSlug(?string $wanted, string $title, ?int $ignoreId = null): string
    {
        $base = Str::slug(Str::limit($wanted ?: $title, 150, '')) ?: 'exam';
        $slug = $base;
        for ($i = 2; ExamSet::query()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))->exists(); $i++) {
            $slug = $base.'-'.$i;
        }

        return $slug;
    }

    /** @return array<string, mixed> */
    private function snapSet(ExamSet $set): array
    {
        return [
            'public_id' => $set->public_id, 'slug' => $set->slug, 'title' => $set->title, 'kind' => $set->kind->value,
            'skill' => $set->skill?->value, 'module' => $set->module->value, 'status' => $set->status->value,
        ];
    }
}
