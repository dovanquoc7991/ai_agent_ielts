<?php

namespace App\Services\Vocabulary;

use App\Enums\AttemptStatus;
use App\Enums\UserWordSource;
use App\Enums\UserWordState;
use App\Enums\VocabWordStatus;
use App\Exceptions\ApiProblemException;
use App\Exceptions\ReasonedValidationException;
use App\Models\ExamAttempt;
use App\Models\User;
use App\Models\UserLearningSetting;
use App\Models\UserWord;
use App\Models\VocabDeckWord;
use App\Models\VocabReview;
use App\Models\VocabWord;
use App\Services\Gamification\ActivityRewards;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** A learner's saved words (bank saves and custom words) and learning settings. Everything is scoped to the owner. */
class UserWordService
{
    /** Defaults of an account that never saved settings (match the column defaults). */
    private const SETTING_DEFAULTS = ['daily_new_cards' => 10, 'accent' => 'en-GB', 'show_vi' => true, 'sound' => true, 'speech_rate' => 1.0];

    public function __construct(private readonly UserDeckService $decks, private readonly ActivityRewards $rewards) {}

    /** @param array<string, mixed> $f validated filters: state, source, q, deck (public id), due (needs review), missed (last answered wrong, or not), sort (recent|alpha) */
    public function paginate(User $user, array $f, int $perPage): LengthAwarePaginator
    {
        $query = UserWord::query()->where('user_id', $user->id)->with(['word.senses', 'word.topics']);
        foreach (['state', 'source'] as $col) {
            if (! empty($f[$col])) {
                $query->where($col, $f[$col]);
            }
        }
        if ($like = VocabularyText::like($f['q'] ?? null)) {
            $query->where(fn ($q) => $q->where('term', 'like', $like)->orWhere('meaning', 'like', $like));
        }
        if (! empty($f['deck'])) {
            $deck = $this->decks->findVisible($user, $f['deck'], false);
            $memberships = $deck ? VocabDeckWord::query()->where('deck_id', $deck->id) : null;
            $query->when($memberships === null, fn ($q) => $q->whereRaw('0 = 1'))
                ->when($memberships !== null, fn ($q) => $q->where(fn ($w) => $w
                    ->whereIn('id', (clone $memberships)->whereNotNull('user_word_id')->select('user_word_id'))
                    ->orWhereIn('word_id', (clone $memberships)->whereNotNull('word_id')->select('word_id'))));
        }

        if (! empty($f['due'])) {
            $this->whereNeedsReview($query);
        }
        if (array_key_exists('missed', $f)) {
            $this->whereMissed($query, $user, filter_var($f['missed'], FILTER_VALIDATE_BOOLEAN));
        }

        $query = ! empty($f['due']) ? $query->orderBy('due_on')->orderBy('term_key')->orderBy('id') : (($f['sort'] ?? 'recent') === 'alpha'
            ? $query->orderBy('term_key')->orderBy('id')
            : $query->orderByDesc('id'));

        return $query->paginate($perPage)->withQueryString();
    }

    /** A word needs review when it is not suspended and its due day (learner-local) has come. */
    public function whereNeedsReview(Builder $query): Builder
    {
        $today = CarbonImmutable::now()->setTimezone(SrsScheduler::timezone())->toDateString();

        return $query->where('suspended', false)->whereNotNull('due_on')->where('due_on', '<=', $today);
    }

    /** Words the learner last got wrong (suspended ones left out), or, with `$missed` false, every other word. */
    private function whereMissed(Builder $query, User $user, bool $missed): Builder
    {
        $ids = VocabReview::latestMissedWordIds($user->id);

        return $missed ? $query->where('suspended', false)->whereIn('id', $ids) : $query->whereNotIn('id', $ids);
    }

    /** @return array<string, int> */
    public function counts(User $user): array
    {
        $byState = UserWord::query()->where('user_id', $user->id)->select('state', DB::raw('count(*) as n'))->groupBy('state')->pluck('n', 'state');
        $out = [];
        foreach (UserWordState::cases() as $state) {
            $out[$state->value] = (int) ($byState[$state->value] ?? 0);
        }
        $flags = UserWord::query()->where('user_id', $user->id)
            ->selectRaw('coalesce(sum(leech), 0) as leech, coalesce(sum(suspended), 0) as suspended')->first();

        $due = $this->whereNeedsReview(UserWord::query()->where('user_id', $user->id))->count();

        return $out + ['total' => array_sum($out), 'leech' => (int) $flags->leech, 'suspended' => (int) $flags->suspended, 'due' => $due,
            'missed' => $this->whereMissed(UserWord::query()->where('user_id', $user->id), $user, true)->count()];
    }

    public function find(User $user, string $publicId): UserWord
    {
        return UserWord::query()->where('user_id', $user->id)->where('public_id', $publicId)->with(['word.senses', 'word.topics'])->firstOrFail();
    }

    /**
     * Saves a bank word (`word_id`) or a custom word. A duplicate (same normalised term + pos) is 409
     * `already_saved` with the existing public id; a soft-deleted row is restored (progress kept).
     *
     * @return array{0: UserWord, 1: bool} the row and whether it was restored
     */
    public function save(User $user, array $data): array
    {
        if (! empty($data['word_id'])) {
            $word = VocabWord::query()->where('public_id', $data['word_id'])->where('status', VocabWordStatus::PUBLISHED->value)->first()
                ?? throw ValidationException::withMessages(['word_id' => 'The selected word does not exist.']);
            $fields = ['word_id' => $word->id, 'term' => $word->headword, 'term_key' => $word->headword_key, 'pos' => $word->pos,
                'meaning' => null, 'example' => null, 'note' => $data['note'] ?? null, 'source' => UserWordSource::BANK,
                'source_ref' => null, 'context_sentence' => null];
        } else {
            $key = VocabularyText::key($data['term']);
            if ($key === '') {
                throw ValidationException::withMessages(['term' => 'The term must contain letters or digits.']);
            }
            $fields = ['word_id' => null, 'term' => $data['term'], 'term_key' => $key, 'pos' => VocabularyText::pos($data['pos'] ?? null),
                'meaning' => $data['meaning'], 'example' => $data['example'] ?? null, 'note' => $data['note'] ?? null, 'source' => UserWordSource::MANUAL,
                'source_ref' => null, 'context_sentence' => null];
        }

        $fields = $this->withExamSource($user, $data, $fields);

        try {
            [$row, $restored] = DB::transaction(function () use ($user, $fields) {
                // Serialise this learner's saves so the cap cannot be overshot concurrently.
                User::query()->whereKey($user->id)->lockForUpdate()->first();
                $existing = UserWord::withTrashed()->where('user_id', $user->id)->where('term_key', $fields['term_key'])
                    ->where('pos', $fields['pos'])->lockForUpdate()->first();
                if ($existing && ! $existing->trashed()) {
                    throw $this->alreadySaved($existing);
                }
                $this->assertRoom($user);
                if ($existing) {
                    $existing->restore();
                    $existing->fill($fields)->save();

                    return [$existing, true];
                }

                return [UserWord::create($fields + ['user_id' => $user->id]), false];
            });
        } catch (QueryException $e) {
            // Concurrent identical save won the unique(user_id, term_key, pos) race.
            $existing = UserWord::query()->where('user_id', $user->id)->where('term_key', $fields['term_key'])->where('pos', $fields['pos'])->first();
            throw $existing ? $this->alreadySaved($existing) : $e;
        }

        if (! $restored) { // bringing back a deleted word is not a new one
            $this->rewards->wordSaved($user);
        }

        return [$row->refresh()->load(['word.senses', 'word.topics']), $restored];
    }

    /**
     * VOC-24/25: the word comes from a Reading passage or Listening transcript of the learner's own finished attempt. Checks
     * (owner scoped, so a foreign or unknown attempt is the same 422): the attempt is SUBMITTED, its review is visible
     * (`feedback.mode` is not `none`), it has a section of that skill and, when given, the question number exists in that skill.
     * Stores `source`, `source_ref {attempt_public_id, question_number}` and `context_sentence`; a custom word without an
     * example takes the context sentence as its example. Duplicates keep the existing rule (409 `already_saved`).
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $fields
     * @return array<string, mixed>
     */
    private function withExamSource(User $user, array $data, array $fields): array
    {
        if (empty($data['source'])) {
            return $fields;
        }
        $ref = (array) $data['source_ref'];
        $attempt = ExamAttempt::query()->where('user_id', $user->id)->where('public_id', $ref['attempt_id'])->first()
            ?? throw ValidationException::withMessages(['source_ref.attempt_id' => 'The selected attempt does not exist.']);
        if ($attempt->status !== AttemptStatus::SUBMITTED) {
            throw ReasonedValidationException::reason('attempt_not_finished', ['source_ref.attempt_id' => 'Words can be saved from an attempt once it is submitted.']);
        }
        if (($attempt->config_snapshot['feedback']['mode'] ?? 'after_submit') === 'none') {
            throw ReasonedValidationException::reason('review_unavailable', ['source_ref.attempt_id' => 'This attempt has no review to save words from.']);
        }
        $items = DB::table('exam_items')->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $attempt->exam_version_id)->where('exam_sections.skill', $data['source']);
        if (! (clone $items)->exists()) {
            throw ReasonedValidationException::reason('source_mismatch', ['source' => 'This attempt has no '.strtolower($data['source']).' section.']);
        }
        $number = isset($ref['question_number']) ? (int) $ref['question_number'] : null;
        if ($number !== null && ! (clone $items)->where('exam_items.number_start', '<=', $number)->where('exam_items.number_end', '>=', $number)->exists()) {
            throw ReasonedValidationException::reason('unknown_question', ['source_ref.question_number' => 'This question does not exist in the attempt.']);
        }
        $context = $ref['context_sentence'] ?? null;

        return array_merge($fields, [
            'source' => UserWordSource::from($data['source']),
            'source_ref' => ['attempt_public_id' => $attempt->public_id, 'question_number' => $number],
            'context_sentence' => $context,
            'example' => $fields['example'] ?? ($fields['word_id'] === null ? $context : null),
        ]);
    }

    /** Custom words: term, pos, meaning, example, note. Bank saves: `note` only. */
    public function update(UserWord $row, array $data): UserWord
    {
        if ($row->word_id !== null) {
            $locked = array_intersect(['term', 'pos', 'meaning', 'example'], array_keys($data));
            if ($locked) {
                throw ValidationException::withMessages(array_fill_keys($locked, 'A saved bank word only allows editing the note.'));
            }
        }
        $rekey = isset($data['term']) || array_key_exists('pos', $data);
        if ($rekey) {
            $term = $data['term'] ?? $row->term;
            $key = VocabularyText::key($term);
            $pos = array_key_exists('pos', $data) ? VocabularyText::pos($data['pos']) : $row->pos;
            if ($key === '') {
                throw ValidationException::withMessages(['term' => 'The term must contain letters or digits.']);
            }
            $data['term'] = $term;
            $data['term_key'] = $key;
            $data['pos'] = $pos;
        }

        try {
            DB::transaction(function () use ($row, $data, $rekey) {
                if ($rekey) {
                    $clash = UserWord::withTrashed()->where('user_id', $row->user_id)->where('term_key', $data['term_key'])
                        ->where('pos', $data['pos'])->where('id', '!=', $row->id)->lockForUpdate()->first();
                    if ($clash && ! $clash->trashed()) {
                        throw $this->alreadySaved($clash);
                    }
                    // The learner's own removed word: the renamed word takes its place (a tombstone must not block it).
                    $clash?->forceDelete();
                }
                $row->fill($data)->save();
            });
        } catch (QueryException $e) {
            // A concurrent save took the key between the check and the write: report it, never a 500.
            $other = UserWord::query()->where('user_id', $row->user_id)->where('term_key', $data['term_key'] ?? '')
                ->where('pos', $data['pos'] ?? '')->where('id', '!=', $row->id)->first();
            throw $other ? $this->alreadySaved($other) : ValidationException::withMessages(['term' => 'This word could not be saved; please try again.']);
        }

        return $row->load(['word.senses', 'word.topics']);
    }

    public function delete(UserWord $row): void
    {
        $row->delete();
    }

    public function settings(User $user): UserLearningSetting
    {
        return UserLearningSetting::query()->find($user->id) ?? (new UserLearningSetting(self::SETTING_DEFAULTS))->forceFill(['user_id' => $user->id]);
    }

    /** Created lazily on the first PUT; omitted fields keep their current value. */
    public function updateSettings(User $user, array $data): UserLearningSetting
    {
        $row = UserLearningSetting::query()->firstOrNew(['user_id' => $user->id], self::SETTING_DEFAULTS);
        $row->forceFill($data + ['user_id' => $user->id])->save();

        return $row->refresh();
    }

    private function assertRoom(User $user): void
    {
        $max = (int) config('vocabulary.limits.user_words');
        if (UserWord::query()->where('user_id', $user->id)->count() >= $max) {
            throw ReasonedValidationException::reason('limit_reached', ['term' => "You can keep at most {$max} saved words."]);
        }
    }

    private function alreadySaved(UserWord $existing): ApiProblemException
    {
        return ApiProblemException::conflict('already_saved', 'This word is already in your words.',
            $existing->trashed() ? [] : ['data' => ['id' => $existing->public_id]]);
    }
}
