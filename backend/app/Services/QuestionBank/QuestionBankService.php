<?php

namespace App\Services\QuestionBank;

use App\Enums\ContentStatus;
use App\Enums\MediaKind;
use App\Enums\MediaStatus;
use App\Enums\Module;
use App\Enums\QuestionType;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionGroup;
use App\Models\User;
use App\Support\AuditLogger;
use App\Support\HtmlSanitizer;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Passages and question groups of the central bank (QUESTION_BANK_DESIGN sections 4 to 6).
 *
 * Copy-on-write: a row with frozen_at set (referenced by a published exam version) is NEVER updated. Updating it
 * creates revision N+1 (same lineage_id, new public_id, DRAFT, not frozen) and leaves the old row untouched.
 * Only status (archive/restore) may change on a frozen row. An unfrozen row is edited in place.
 */
class QuestionBankService
{
    public function __construct(private readonly QuestionPayloadValidator $validator) {}

    // ---------------------------------------------------------------------------------------------------------
    // Passages
    // ---------------------------------------------------------------------------------------------------------

    public function createPassage(array $data, User $actor, ?Request $request = null): Passage
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            $attrs = $this->passageAttributes($data, null);
            $attrs = $this->applyOrigin($attrs, $data, $actor);
            $passage = Passage::create($attrs + ['revision' => 1, 'created_by' => $actor->id]);
            AuditLogger::recordFor('passage.created', $passage, $actor, $this->snap($passage), request: $request);

            return $passage->load('audioAsset');
        });
    }

    /** @return array{0: Passage, 1: bool} [passage, revised] */
    public function updatePassage(Passage $passage, array $data, User $actor, ?Request $request = null): array
    {
        return DB::transaction(function () use ($passage, $data, $actor, $request) {
            $row = Passage::query()->lockForUpdate()->findOrFail($passage->id);
            $attrs = $this->passageAttributes($data, $row);

            if (! $row->isFrozen()) {
                if ($attrs['skill'] !== $row->skill->value && ($row->groups()->exists() || ExamPart::query()->where('passage_id', $row->id)->exists())) {
                    throw ValidationException::withMessages(['skill' => ['The skill of a passage used by question groups or exam parts cannot change; create a new passage instead.']]);
                }
                $before = $this->snap($row);
                $attrs = $this->applyOrigin($attrs, $data, $actor);
                $attrs = $this->dropConfirmationWhenContentChanged($attrs, $data, $this->passageContentChanged($row, $attrs));
                $row->fill($attrs)->save();
                AuditLogger::recordFor('passage.updated', $row, $actor, $this->snap($row), $before, $request);

                return [$row->load('audioAsset'), false];
            }

            $this->assertLatestRevision(Passage::class, $row);
            $attrs['status'] = ContentStatus::DRAFT->value; // a revision always starts as DRAFT and must be marked READY again
            $new = Passage::create($this->applyOrigin($attrs, $data, $actor) + [
                'lineage_id' => $row->lineage_id,
                'revision' => $this->nextRevision(Passage::class, $row->lineage_id),
                'created_by' => $actor->id,
            ]);
            AuditLogger::recordFor('passage.revised', $new, $actor, $this->snap($new) + ['revised_from' => $row->public_id], request: $request);

            return [$new->load('audioAsset'), true];
        });
    }

    public function deletePassage(Passage $passage, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($passage, $actor, $request) {
            $row = Passage::query()->lockForUpdate()->findOrFail($passage->id);
            $this->assertDeletable($row, 'passage',
                $row->groups()->exists() || ExamPart::query()->where('passage_id', $row->id)->exists());
            $before = $this->snap($row);
            $row->delete();
            AuditLogger::recordFor('passage.deleted', $row, $actor, [], $before, $request);
        });
    }

    /** @return array<string, mixed> columns of the passage after merging $data over $existing */
    private function passageAttributes(array $data, ?Passage $existing): array
    {
        $merged = [];
        foreach (['skill', 'module', 'title', 'body', 'audio_asset_id', 'transcript', 'explanation_html', 'status', 'source'] as $key) {
            $merged[$key] = array_key_exists($key, $data)
                ? $data[$key]
                : ($existing === null ? null : $this->current($existing, $key));
        }
        $skill = Skill::from($this->scalar($merged['skill']));
        $errors = [];

        if (! in_array($skill, [Skill::READING, Skill::LISTENING], true)) {
            $errors['skill'][] = 'A passage belongs to the READING or LISTENING skill.';
        }
        $audio = null;
        if ($merged['audio_asset_id'] !== null && $merged['audio_asset_id'] !== '') {
            $audio = $this->mediaByPublicId($this->scalar($merged['audio_asset_id']));
            if ($audio === null || $audio->kind !== MediaKind::AUDIO) {
                $errors['audio_asset_id'][] = 'audio_asset_id must reference an uploaded AUDIO media asset.';
            } elseif ($skill !== Skill::LISTENING) {
                $errors['audio_asset_id'][] = 'Only Listening passages have audio.';
            }
        }
        $status = ContentStatus::from($this->scalar($merged['status'] ?? 'DRAFT'));
        if ($status === ContentStatus::READY) {
            if ($skill === Skill::READING && trim(strip_tags((string) $merged['body'])) === '') {
                $errors['body'][] = 'A READY Reading passage needs its text (body).';
            }
            if ($skill === Skill::LISTENING && $audio === null) {
                $errors['audio_asset_id'][] = 'A READY Listening passage needs an audio file.';
            }
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return [
            'skill' => $skill->value,
            'module' => $this->scalar($merged['module']),
            'title' => $this->plain((string) $merged['title']),
            'body' => $this->sanitizeBody($merged['body']),
            'audio_asset_id' => $audio?->id,
            'transcript' => $this->plainOrNull($merged['transcript']),
            'explanation_html' => HtmlSanitizer::clean($merged['explanation_html'], QuestionPayloadValidator::TEMPLATE_TAGS, QuestionPayloadValidator::TEMPLATE_ATTRIBUTES),
            'status' => $status->value,
            'source' => $this->plainOrNull($merged['source']),
        ];
    }

    // ---------------------------------------------------------------------------------------------------------
    // Question groups
    // ---------------------------------------------------------------------------------------------------------

    public function createGroup(array $data, User $actor, ?Request $request = null): QuestionGroup
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            [$attrs, $questions] = $this->groupAttributes($data);
            $attrs = $this->applyOrigin($attrs, $data, $actor);
            $group = QuestionGroup::create($attrs + ['revision' => 1, 'created_by' => $actor->id]);
            $this->writeQuestions($group, $questions);
            AuditLogger::recordFor('question_group.created', $group, $actor, $this->snap($group), request: $request);

            return $this->loadGroup($group);
        });
    }

    /**
     * Full replacement of the group definition. Unfrozen: edited in place. Frozen: a new DRAFT revision.
     *
     * @return array{0: QuestionGroup, 1: bool} [group, revised]
     */
    public function updateGroup(QuestionGroup $group, array $data, User $actor, ?Request $request = null): array
    {
        return DB::transaction(function () use ($group, $data, $actor, $request) {
            $row = QuestionGroup::query()->lockForUpdate()->findOrFail($group->id);
            if (($data['question_type'] ?? $row->question_type->value) !== $row->question_type->value || ($data['skill'] ?? $row->skill->value) !== $row->skill->value) {
                throw ValidationException::withMessages(['question_type' => ['The skill and question type of a group cannot change; create a new group instead.']]);
            }
            [$attrs, $questions] = $this->groupAttributes($data);
            if (! array_key_exists('source', $data)) {
                $attrs['source'] = $row->source; // a PUT without source must not erase the import:<hash> marker
            }

            if (! $row->isFrozen()) {
                $before = $this->snap($row);
                $contentBefore = $this->groupFingerprint($row->id);
                $row->fill($this->applyOrigin($attrs, $data, $actor))->save();
                $row->questions()->delete(); // cascades keys and explanations; the group was never published
                $this->writeQuestions($row, $questions);
                $cleared = $this->dropConfirmationWhenContentChanged([], $data, $contentBefore !== $this->groupFingerprint($row->id));
                if ($cleared !== []) {
                    $row->forceFill($cleared)->save();
                }
                AuditLogger::recordFor('question_group.updated', $row, $actor, $this->snap($row), $before, $request);

                return [$this->loadGroup($row), false];
            }

            $this->assertLatestRevision(QuestionGroup::class, $row);
            $attrs['status'] = ContentStatus::DRAFT->value; // a revision always starts as DRAFT and must be marked READY again
            $new = QuestionGroup::create($this->applyOrigin($attrs, $data, $actor) + [
                'lineage_id' => $row->lineage_id,
                'revision' => $this->nextRevision(QuestionGroup::class, $row->lineage_id),
                'created_by' => $actor->id,
            ]);
            $this->writeQuestions($new, $questions);
            AuditLogger::recordFor('question_group.revised', $new, $actor, $this->snap($new) + ['revised_from' => $row->public_id], request: $request);

            return [$this->loadGroup($new), true];
        });
    }

    public function deleteGroup(QuestionGroup $group, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($group, $actor, $request) {
            $row = QuestionGroup::query()->lockForUpdate()->findOrFail($group->id);
            $this->assertDeletable($row, 'question group', ExamItem::query()->where('question_group_id', $row->id)->exists());
            $before = $this->snap($row);
            $row->delete();
            AuditLogger::recordFor('question_group.deleted', $row, $actor, [], $before, $request);
        });
    }

    public function loadGroup(QuestionGroup $group): QuestionGroup
    {
        return $group->load(['passage', 'questions.answers', 'questions.explanation']);
    }

    /** Exam versions that reference the group: [{exam_set_id, title, version, status}]. */
    public function usage(QuestionGroup $group): array
    {
        return ExamItem::query()->where('question_group_id', $group->id)
            ->with('part.section.version.set')->get()
            ->map(fn ($item) => $item->part->section->version)
            ->unique('id')->values()
            ->map(fn ($v) => [
                'exam_set_id' => $v->set->public_id, 'title' => $v->set->title,
                'version' => $v->version, 'status' => $v->status->value,
            ])->all();
    }

    /**
     * @return array{0: array<string, mixed>, 1: list<array<string, mixed>>} [group columns, normalized questions]
     */
    private function groupAttributes(array $data): array
    {
        $type = QuestionType::from($data['question_type']);
        $skill = Skill::from($data['skill']);
        $errors = [];
        if (! in_array($skill, $type->skills(), true)) {
            $errors['skill'][] = "{$type->value} questions belong to: ".implode(', ', array_map(fn ($s) => $s->value, $type->skills())).'.';
        }

        $passage = null;
        if (! empty($data['passage_id'])) {
            $passage = Passage::query()->where('public_id', $data['passage_id'])->first();
            if ($passage === null) {
                $errors['passage_id'][] = 'The passage does not exist.';
            } elseif (in_array($skill, [Skill::WRITING, Skill::SPEAKING], true)) {
                $errors['passage_id'][] = 'Writing and Speaking groups have no passage.';
            } elseif ($passage->skill !== $skill) {
                $errors['passage_id'][] = "The passage is a {$passage->skill->value} passage; the group is {$skill->value}.";
            } elseif (! Module::from($data['module'])->accepts($passage->module)) {
                $errors['passage_id'][] = "The passage is tagged {$passage->module->value}, which does not fit the group module {$data['module']}.";
            } elseif ($passage->status === ContentStatus::ARCHIVED) {
                $errors['passage_id'][] = 'The passage is archived.';
            }
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        $status = ContentStatus::from($data['status'] ?? 'DRAFT');
        $normalized = $this->validator->validate($type, $data['payload'] ?? [], $data['questions'] ?? [], $status === ContentStatus::READY);

        $questions = [];
        foreach (array_values($data['questions'] ?? []) as $i => $q) {
            $questions[] = [
                'marks' => (int) ($q['marks'] ?? 1),
                'slot_label' => isset($q['slot_label']) ? $this->plainOrNull($q['slot_label']) : null,
                'payload' => $normalized['questions'][$i]['payload'],
                'answers' => $normalized['questions'][$i]['answers'],
                'explanation' => $this->explanation($q['explanation'] ?? null),
            ];
        }

        return [[
            'skill' => $skill->value,
            'module' => $data['module'],
            'question_type' => $type->value,
            'passage_id' => $passage?->id,
            'title' => $this->plain($data['title']),
            'instruction' => $this->plainOrNull($data['instruction'] ?? null),
            'payload' => $normalized['payload'],
            'scoring_mode' => $type->scoringMode()->value,
            'status' => $status->value,
            'source' => $this->plainOrNull($data['source'] ?? null),
        ], $questions];
    }

    /** @param  list<array<string, mixed>>  $questions */
    private function writeQuestions(QuestionGroup $group, array $questions): void
    {
        foreach ($questions as $i => $q) {
            $question = Question::create([
                'question_group_id' => $group->id, 'position' => $i + 1, 'marks' => $q['marks'],
                'payload' => $q['payload'], 'slot_label' => $q['slot_label'],
            ]);
            foreach ($q['answers'] as $a) {
                $question->answers()->create($a);
            }
            if ($q['explanation'] !== null) {
                $question->explanation()->create(['body' => $q['explanation']]);
            }
        }
    }

    /** @return array{en: string, vi?: string}|null */
    private function explanation(mixed $raw): ?array
    {
        if (! is_array($raw)) {
            return null;
        }
        $out = [];
        foreach (['en', 'vi'] as $locale) {
            $text = isset($raw[$locale]) && is_string($raw[$locale]) ? trim(strip_tags($raw[$locale])) : '';
            if ($text !== '') {
                $out[$locale] = $text;
            }
        }

        return $out === [] ? null : $out;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Archive / restore (status only, allowed on frozen rows)
    // ---------------------------------------------------------------------------------------------------------

    public function archive(Passage|QuestionGroup $item, User $actor, ?Request $request = null): Passage|QuestionGroup
    {
        return $this->changeStatus($item, ContentStatus::ARCHIVED, $actor, $request, 'archived');
    }

    public function restore(Passage|QuestionGroup $item, User $actor, ?Request $request = null): Passage|QuestionGroup
    {
        return $this->changeStatus($item, $item->isFrozen() ? ContentStatus::READY : ContentStatus::DRAFT, $actor, $request, 'restored');
    }

    private function changeStatus(Passage|QuestionGroup $item, ContentStatus $to, User $actor, ?Request $request, string $verb): Passage|QuestionGroup
    {
        return DB::transaction(function () use ($item, $to, $actor, $request, $verb) {
            $row = $item::query()->lockForUpdate()->findOrFail($item->id);
            if ($verb === 'archived' ? $row->status === ContentStatus::ARCHIVED : $row->status !== ContentStatus::ARCHIVED) {
                return $row;
            }
            $before = $row->status->value;
            $row->forceFill(['status' => $to->value])->save();
            $name = $row instanceof Passage ? 'passage' : 'question_group';
            AuditLogger::recordFor("$name.$verb", $row, $actor, ['status' => $to->value], ['status' => $before], $request);

            return $row;
        });
    }

    /** Called inside the publish transaction: every passage and group the version uses becomes immutable. */
    public function freeze(array $passageIds, array $groupIds): void
    {
        $now = now();
        if ($passageIds) {
            Passage::query()->whereIn('id', $passageIds)->whereNull('frozen_at')->update(['frozen_at' => $now]);
        }
        if ($groupIds) {
            QuestionGroup::query()->whereIn('id', $groupIds)->whereNull('frozen_at')->update(['frozen_at' => $now]);
        }
    }

    // ---------------------------------------------------------------------------------------------------------
    // Shared helpers
    // ---------------------------------------------------------------------------------------------------------

    private function assertDeletable(Passage|QuestionGroup $row, string $label, bool $referenced): void
    {
        if ($row->isFrozen()) {
            throw ApiProblemException::conflict('bank_item_frozen', "This $label is part of a published exam version and cannot be deleted. Archive it instead.");
        }
        if ($referenced) {
            throw ApiProblemException::conflict('bank_item_in_use', "This $label is used by other content or an exam version and cannot be deleted. Remove the references or archive it instead.");
        }
    }

    private function assertLatestRevision(string $class, Passage|QuestionGroup $row): void
    {
        $newer = $class::query()->where('lineage_id', $row->lineage_id)->where('revision', '>', $row->revision)->orderByDesc('revision')->first();
        if ($newer !== null) {
            throw ApiProblemException::conflict('newer_revision_exists',
                "Revision {$row->revision} is frozen and revision {$newer->revision} already exists. Edit revision {$newer->revision} instead.",
                ['data' => ['latest_revision_id' => $newer->public_id, 'latest_revision' => $newer->revision]]);
        }
    }

    private function nextRevision(string $class, string $lineageId): int
    {
        return ((int) $class::query()->where('lineage_id', $lineageId)->max('revision')) + 1;
    }

    /**
     * QB-10. `confirm_original` true records who confirmed and when; false clears it; absent keeps the current
     * confirmation (in-place edit) or leaves it empty (new row / new revision: a new declaration is required).
     */
    private function applyOrigin(array $attrs, array $data, User $actor): array
    {
        if (array_key_exists('confirm_original', $data)) {
            $confirm = filter_var($data['confirm_original'], FILTER_VALIDATE_BOOLEAN);
            $attrs['original_content_confirmed_at'] = $confirm ? now() : null;
            $attrs['original_content_confirmed_by'] = $confirm ? $actor->id : null;
        }

        return $attrs;
    }

    /**
     * QB-10: the declaration covers the content it was given for. Changing that content in place withdraws the
     * confirmation unless the same request confirms again (`confirm_original` true).
     */
    private function dropConfirmationWhenContentChanged(array $attrs, array $data, bool $contentChanged): array
    {
        $reaffirmed = array_key_exists('confirm_original', $data) && filter_var($data['confirm_original'], FILTER_VALIDATE_BOOLEAN);
        if ($contentChanged && ! $reaffirmed) {
            $attrs['original_content_confirmed_at'] = null;
            $attrs['original_content_confirmed_by'] = null;
        }

        return $attrs;
    }

    private function passageContentChanged(Passage $row, array $attrs): bool
    {
        $audio = $row->audio_asset_id === null ? null : (int) $row->audio_asset_id;

        return $attrs['body'] !== $row->body || $attrs['transcript'] !== $row->transcript || $attrs['audio_asset_id'] !== $audio;
    }

    /** Canonical JSON of everything a group declares as content (instruction, payload, questions, keys, explanations), read from the DB. */
    private function groupFingerprint(int $id): string
    {
        $group = QuestionGroup::query()->with(['questions.answers', 'questions.explanation'])->findOrFail($id);

        return json_encode($this->canonical([
            'instruction' => $group->instruction,
            'payload' => $group->payload,
            'questions' => $group->questions->map(fn ($q) => [
                'marks' => $q->marks, 'slot_label' => $q->slot_label, 'payload' => $q->payload,
                'answers' => $q->answers->map(fn ($a) => [$a->value, $a->normalized, $a->position, $a->is_primary])->all(),
                'explanation' => $q->explanation?->body,
            ])->all(),
        ]), JSON_UNESCAPED_UNICODE);
    }

    /** Sorts object keys recursively (MySQL JSON does not preserve key order). */
    private function canonical(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        $value = array_map(fn ($v) => $this->canonical($v), $value);
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    private function mediaByPublicId(string $publicId): ?MediaAsset
    {
        return MediaAsset::query()->where('public_id', $publicId)->where('status', '!=', MediaStatus::REJECTED->value)->first();
    }

    private function current(Passage $p, string $key): mixed
    {
        return match ($key) {
            'audio_asset_id' => $p->audioAsset?->public_id,
            'skill', 'module', 'status' => $p->{$key}->value,
            default => $p->{$key},
        };
    }

    private function scalar(mixed $v): string
    {
        return $v instanceof \BackedEnum ? (string) $v->value : (string) $v;
    }

    private function plain(string $text): string
    {
        return trim(strip_tags($text));
    }

    private function plainOrNull(mixed $text): ?string
    {
        $clean = is_string($text) ? trim(strip_tags($text)) : '';

        return $clean === '' ? null : $clean;
    }

    /** Tags and attributes a Reading body may contain (formatting is preserved; see App\Support\HtmlSanitizer). */
    public const BODY_TAGS = HtmlSanitizer::RICH_TAGS;

    public const BODY_ATTRIBUTES = HtmlSanitizer::RICH_ATTRIBUTES;

    /** Reading text: parsed and rebuilt by App\Support\HtmlSanitizer with the rich allow-list. */
    private function sanitizeBody(mixed $body): ?string
    {
        return HtmlSanitizer::clean($body, self::BODY_TAGS, self::BODY_ATTRIBUTES);
    }

    /** @return array<string, mixed> small auditable view (never content or keys) */
    private function snap(Model $m): array
    {
        $out = ['original_content_confirmed' => $m->original_content_confirmed_at !== null]; // QB-10 grant/clear shows in the audit
        foreach (['public_id', 'lineage_id', 'revision', 'skill', 'module', 'question_type', 'title', 'status'] as $key) {
            $value = $m->{$key} ?? null;
            if ($value !== null) {
                $out[$key] = $value instanceof \BackedEnum ? $value->value : $value;
            }
        }

        return $out;
    }
}
