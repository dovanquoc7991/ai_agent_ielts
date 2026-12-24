<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Http\Resources\Api\V1\Exam\StudentAttemptSummaryResource;
use App\Models\ExamAttempt;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\User;
use App\Services\Bundles\BundleAccessService;
use App\Services\Entitlements\PlanService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Catalog rules and attempt start (EXAM_ENGINE_ARCHITECTURE section 8, ADR-018). Inside ONE transaction the user row is
 * locked (parallel starts of one user are serialized), a repeated start key or an existing IN_PROGRESS attempt of the
 * same exam and mode is returned instead of a new one, and only a new attempt is checked against the monthly plan quota
 * (PlanService::assertCanStart) and the rolling start cap. A refusal throws inside the transaction, so no attempt row
 * survives. Nothing is charged at start: the attempt counts later (counted_at, AnswerSaveService / AttemptSubmitService).
 * Resume and replay are never checked. An IN_PROGRESS attempt is matched per exam SET and mode (not per version).
 */
class AttemptStartService
{
    /** Set kinds served to students: single-skill sets of `servedSkills()`, and Full Mocks (skill null). */
    public const SUPPORTED_MODES = [ExamMode::FULL_MOCK, ExamMode::SKILL_TEST, ExamMode::PART_TEST];

    /** @return list<Skill> skills served to students now (`exam.served_skills`) */
    public static function servedSkills(): array
    {
        return array_values(array_filter(array_map(fn ($s) => Skill::tryFrom((string) $s), (array) config('exam.served_skills'))));
    }

    public function __construct(
        private readonly PlanService $plans,
        private readonly AttemptStateService $state,
        private readonly BundleAccessService $bundles,
    ) {}

    /** @return Builder<ExamSet> published, non-archived sets of the supported scope */
    public function catalogQuery(): Builder
    {
        return ExamSet::query()->visibleToStudents()
            ->whereIn('kind', array_map(fn (ExamMode $m) => $m->value, self::SUPPORTED_MODES))
            ->where(fn (Builder $q) => $q->whereIn('skill', array_map(fn (Skill $s) => $s->value, self::servedSkills()))
                ->orWhere(fn (Builder $f) => $f->where('kind', ExamMode::FULL_MOCK->value)->whereNull('skill')));
    }

    /**
     * Effective configuration for a set's current version and mode. A single-section version also applies that
     * section's override (the attempt is single-scope). `$skill` is null for a Full Mock.
     *
     * @return array{config: array<string, mixed>}
     */
    public function requirement(ExamVersion $version, ExamMode $mode, ?Skill $skill): array
    {
        $version->loadMissing('sections');
        $section = $version->sections->count() === 1 ? $version->sections->first() : null;

        return ['config' => ExamConfig::resolve($mode, $version->config, $section?->config, $skill)];
    }

    /**
     * Sets the `catalog` attribute (question count, quota access, the user's IN_PROGRESS attempt and, for the detail,
     * the resolved config and time limit) that StudentExamResource reads. Sets need `currentVersion`. The plan quota
     * is read once per call. `access.allowed` is whether a NEW start of the set's mode fits the quota now (resuming
     * `active_attempt_id` is always possible).
     *
     * @param  iterable<ExamSet>  $sets
     */
    public function annotate(User $user, iterable $sets, bool $detailed = false): void
    {
        $sets = collect($sets);
        // Any IN_PROGRESS attempt of the set (an older version too, after a republish); the highest id wins.
        $active = ExamAttempt::query()->where('user_id', $user->id)->where('status', AttemptStatus::IN_PROGRESS->value)
            ->whereIn('exam_version_id', ExamVersion::query()->select('id')->whereIn('exam_set_id', $sets->pluck('id')->all()))
            ->with('version:id,exam_set_id')->orderBy('id')->get()
            ->mapWithKeys(fn (ExamAttempt $a) => [$a->version->exam_set_id.':'.$a->mode->value => $a]);

        // Batched per request: question totals of every involved version (current ones and those of active attempts),
        // answered counts of the counted active attempts, and the audio rows of the current versions.
        $versionIds = $sets->pluck('current_version_id')->merge($active->pluck('exam_version_id'))->filter()->unique()->values()->all();
        $counts = DB::table('exam_items')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->whereIn('exam_sections.exam_version_id', $versionIds)->whereNotNull('exam_items.number_start')
            ->groupBy('exam_sections.exam_version_id')
            ->selectRaw('exam_sections.exam_version_id as version_id, SUM(exam_items.number_end - exam_items.number_start + 1) as total')
            ->pluck('total', 'version_id');
        $countedIds = $active->filter(fn (ExamAttempt $a) => $a->counted_at !== null)->pluck('id')->all();
        $answered = $countedIds === [] ? collect() : DB::table('attempt_answers')->whereIn('exam_attempt_id', $countedIds)->whereNotNull('answer')
            ->groupBy('exam_attempt_id')->selectRaw('exam_attempt_id, COUNT(*) as n')->pluck('n', 'exam_attempt_id');
        $audio = $this->audioRows($sets->pluck('current_version_id')->filter()->all());
        $outline = $this->outlineRows($sets->pluck('current_version_id')->filter()->all());

        $lastResults = $this->lastResults($user, $sets->pluck('id')->all());
        $quotas = $sets->isEmpty() ? [] : $this->plans->quota($user)['quotas'];
        // Bundles (ADR-023): sets reached by a usable grant skip the quota; sale-only sets without one are locked.
        $owned = $this->bundles->ownedSetIds($user, $sets->pluck('id')->all());
        $lockedIds = $user->isAdmin() ? [] : $sets->filter(fn (ExamSet $s) => $s->sale_only && ! isset($owned[$s->id]))->pluck('id')->all();
        $required = $this->bundles->bundlesContaining($lockedIds);
        foreach ($sets as $set) {
            $version = $set->currentVersion;
            $req = $this->requirement($version, $set->kind, $set->skill);
            $state = $set->scheduleState();
            $reason = match ($state) {
                'UPCOMING' => 'exam_not_open',
                'CLOSED' => 'exam_closed',
                default => match (true) {
                    isset($owned[$set->id]) => null,
                    in_array($set->id, $lockedIds, true) => 'bundle_required',
                    default => ($quotas[$set->kind->value]['remaining'] ?? null) === 0 ? 'quota_exceeded' : null, // null remaining = unlimited
                },
            };
            $allowed = $reason === null;
            $attempt = $active[$set->id.':'.$set->kind->value] ?? null;
            $unfinished = $attempt !== null && $attempt->counted_at !== null
                ? ['attempt_id' => $attempt->public_id, 'answered' => (int) ($answered[$attempt->id] ?? 0), 'total' => (int) ($counts[$attempt->exam_version_id] ?? 0)]
                : null;

            $catalog = [
                'question_count' => (int) ($counts[$version->id] ?? 0),
                'parts' => $outline[$version->id]['parts'] ?? [],
                'question_types' => $outline[$version->id]['question_types'] ?? [],
                'access' => ['allowed' => $allowed, 'reason' => $reason],
                'sale_only' => (bool) $set->sale_only,
                'owned_via_bundle' => isset($owned[$set->id]),
                'bundle_required' => $reason === 'bundle_required' ? ['bundles' => $required[$set->id] ?? []] : null,
                'active_attempt_id' => $attempt?->public_id,
                'time_limit_seconds' => $this->timeLimitSeconds($version, $req['config'], $set->skill, $audio[$version->id] ?? collect()),
                'unfinished' => $unfinished,
                'last_result' => $lastResults[$set->id] ?? null,
            ];
            if ($detailed) {
                $catalog['config'] = $req['config'];
            }
            $set->setAttribute('catalog', $catalog);
        }
    }

    /**
     * The user's latest SUBMITTED attempt (any version and mode) per exam set: two queries for the whole page (the
     * latest id per set via a correlated subquery, then those attempts with their scoring records).
     *
     * @param  list<int>  $setIds
     * @return array<int, array{attempt_id: string, submitted_at: ?string, score: ?array}> keyed by exam set id
     */
    private function lastResults(User $user, array $setIds): array
    {
        if ($setIds === []) {
            return [];
        }
        $submitted = AttemptStatus::SUBMITTED->value;
        $latest = DB::table('exam_attempts as a')->join('exam_versions as v', 'v.id', '=', 'a.exam_version_id')
            ->where('a.user_id', $user->id)->where('a.status', $submitted)->whereIn('v.exam_set_id', $setIds)
            ->whereRaw('a.id = (select a2.id from exam_attempts a2 join exam_versions v2 on v2.id = a2.exam_version_id
                where v2.exam_set_id = v.exam_set_id and a2.user_id = ? and a2.status = ?
                order by a2.submitted_at desc, a2.id desc limit 1)', [$user->id, $submitted])
            ->pluck('v.exam_set_id', 'a.id');
        if ($latest->isEmpty()) {
            return [];
        }

        $out = [];
        foreach (ExamAttempt::query()->whereIn('id', $latest->keys()->all())->with('scoringRecords')->get() as $attempt) {
            $out[(int) $latest[$attempt->id]] = [
                'attempt_id' => $attempt->public_id,
                'submitted_at' => $attempt->submitted_at?->toIso8601String(),
                'score' => StudentAttemptSummaryResource::score($attempt),
            ];
        }

        return $out;
    }

    /**
     * Hard time limit in seconds, or null when the timer is advisory. `timer.seconds` wins; otherwise the total audio
     * length plus `timer.review_seconds` when every audio length is known; otherwise the configured skill default.
     * `$audio` are the version's audio rows (see audioRows); loaded here when omitted, so a catalog page passes
     * preloaded rows and costs no extra query per set.
     *
     * @param  Collection<int, object>|null  $audio
     */
    public function timeLimitSeconds(ExamVersion $version, array $config, ?Skill $skill, ?Collection $audio = null): ?int
    {
        $timer = (array) ($config['timer'] ?? []);
        if (! ($timer['enforced'] ?? false) || ($timer['scope'] ?? 'none') === 'none') {
            return null;
        }
        if (is_int($timer['seconds'] ?? null)) {
            return $timer['seconds'];
        }
        $audio ??= $this->audioRows([$version->id])[$version->id] ?? collect();

        if ($skill !== null) {
            return $this->audioSeconds($audio, null, $timer) ?? (int) config('exam.section_seconds.'.$skill->value);
        }

        // Full Mock: every section adds its own time. An audio section takes its audio length + review time when all
        // lengths are known (else the skill default); a section without audio (Reading) takes its skill default.
        $version->loadMissing('sections');

        return (int) $version->sections->sum(fn ($section) => $this->audioSeconds($audio, $section->id, $timer)
            ?? (int) config('exam.section_seconds.'.$section->skill->value));
    }

    /**
     * Audio passages of the parts of the given versions, one query: rows of {section_id, duration_ms} grouped by
     * version id. Only parts whose passage has an audio asset are included.
     *
     * @param  list<int>  $versionIds
     * @return Collection<int, Collection<int, object>>
     */
    private function audioRows(array $versionIds): Collection
    {
        if ($versionIds === []) {
            return collect();
        }

        return DB::table('exam_parts')->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->join('passages', 'passages.id', '=', 'exam_parts.passage_id')
            ->join('media_assets', 'media_assets.id', '=', 'passages.audio_asset_id')
            ->whereIn('exam_sections.exam_version_id', $versionIds)->whereNotNull('passages.audio_asset_id')
            ->get(['exam_sections.exam_version_id as version_id', 'exam_sections.id as section_id', 'media_assets.duration_ms'])
            ->groupBy('version_id');
    }

    /**
     * Total audio length of the version's part passages (optionally of one section) plus `timer.review_seconds`, or
     * null when there is no audio or any length is unknown.
     *
     * @param  Collection<int, object>  $audio
     * @param  array<string, mixed>  $timer
     */
    private function audioSeconds(Collection $audio, ?int $sectionId, array $timer): ?int
    {
        $durations = $audio->when($sectionId !== null, fn ($rows) => $rows->where('section_id', $sectionId))->pluck('duration_ms');
        if ($durations->isNotEmpty() && $durations->every(fn ($ms) => $ms !== null && $ms > 0)) {
            return (int) ceil($durations->sum() / 1000) + (int) ($timer['review_seconds'] ?? 0);
        }

        return null;
    }

    /**
     * `$restart` abandons the user's IN_PROGRESS attempt of the set and mode before creating the new one (same
     * transaction; a replayed key never abandons anything).
     *
     * @throws ApiProblemException 403 exam_not_open / exam_closed / bundle_required / quota_exceeded, 409 mode_not_allowed / idempotency_key_reuse, 429 practice_start_limit
     */
    public function start(User $user, ExamSet $set, ExamMode $mode, ?string $key, string $clientId, bool $restart = false): AttemptStartResult
    {
        $version = $set->currentVersion;
        if ($version === null || $mode !== $set->kind || ! in_array($mode->value, (array) $version->allowed_modes, true)) {
            throw ApiProblemException::conflict('mode_not_allowed', 'This exam cannot be started in that mode.');
        }
        $key ??= (string) Str::ulid();

        if ($found = $this->replayFor($user, $key, $set, $mode)) {
            return new AttemptStartResult($this->claim($found, $clientId), replayed: true);
        }
        if (! $restart && $found = $this->activeFor($user, $set, $mode)) {
            return new AttemptStartResult($this->claim($found, $clientId), resumed: true);
        }

        try {
            return DB::transaction(function () use ($user, $set, $version, $mode, $key, $clientId, $restart) {
                // Serialize this user's starts: after the lock, committed rows of a parallel start are visible.
                User::query()->whereKey($user->id)->lockForUpdate()->first();
                if ($found = $this->replayFor($user, $key, $set, $mode)) {
                    return new AttemptStartResult($this->claim($found, $clientId), replayed: true);
                }
                if ($found = $this->activeFor($user, $set, $mode)) {
                    if (! $restart) {
                        return new AttemptStartResult($this->claim($found, $clientId), resumed: true);
                    }
                    // Restart: close the old attempt in THIS transaction, so a quota refusal below rolls it back.
                    $this->state->abandon($found);
                }

                $this->assertScheduleOpen($set); // before the quota check; a refused restart rolls the abandon back

                return new AttemptStartResult($this->create($user, $version, $set, $mode, $key, $clientId));
            }, 3); // deadlock retries (a no-op when nested in a caller's transaction)
        } catch (UniqueConstraintViolationException $e) {
            // Defence in depth behind the user lock: the twin request won the (user_id, start_key) insert.
            if ($found = $this->replayFor($user, $key, $set, $mode)) {
                return new AttemptStartResult($this->claim($found, $clientId), replayed: true);
            }
            throw $e;
        }
    }

    /** @throws ApiProblemException 403 exam_not_open / exam_closed (ADR-019); only new attempts are checked */
    private function assertScheduleOpen(ExamSet $set): void
    {
        $state = $set->scheduleState();
        if ($state === 'OPEN' || $state === null) {
            return;
        }
        $upcoming = $state === 'UPCOMING';
        throw new ApiProblemException(
            403,
            $upcoming ? 'This exam has not opened yet.' : 'This exam is closed.',
            $upcoming ? 'exam_not_open' : 'exam_closed',
            ['schedule' => $set->schedulePayload()],
        );
    }

    private function create(User $user, ExamVersion $version, ExamSet $set, ExamMode $mode, string $key, string $clientId): ExamAttempt
    {
        $skill = $set->skill;
        // Checks run under the user row lock taken by start(), so parallel starts cannot slip past them.
        // Order after the schedule: bundle grant, sale-only gate, plan quota, then the 24 h cap for every start.
        $grant = $this->bundles->grantFor($user, $set->id);
        if ($grant === null) {
            if ($set->sale_only && ! $user->isAdmin()) {
                throw $this->bundles->bundleRequired($set->id);
            }
            $this->plans->assertCanStart($user, $mode);
        }
        $this->assertStartCap($user);

        $config = $this->requirement($version, $mode, $skill)['config'];
        $now = now();
        $seconds = $this->timeLimitSeconds($version, $config, $skill);

        return ExamAttempt::create([
            'user_id' => $user->id,
            'exam_version_id' => $version->id,
            'bundle_grant_id' => $grant?->id,
            'mode' => $mode,
            'status' => AttemptStatus::IN_PROGRESS,
            'result_status' => ResultStatus::PENDING,
            'config_snapshot' => $config,
            'start_key' => $key,
            'active_client_id' => $clientId,
            'started_at' => $now,
            'deadline_at' => $seconds !== null ? $now->copy()->addSeconds($seconds) : null,
            'last_activity_at' => $now,
            'active_seconds' => 0,
            'active_seconds_tracked' => true,
        ]);
    }

    /**
     * Anti-abuse cap (ADR-018): at most `exam.attempt.start_limit` attempts begun by the user per rolling
     * `start_window_hours`, whatever the mode or status (429). The reason keeps its historical name.
     */
    private function assertStartCap(User $user): void
    {
        $limit = (int) config('exam.attempt.start_limit', 30);
        $hours = (int) config('exam.attempt.start_window_hours', 24);
        if ($limit > 0 && ExamAttempt::query()->where('user_id', $user->id)
            ->where('started_at', '>=', now()->subHours($hours))->lockForUpdate()->count() >= $limit) {
            throw new ApiProblemException(429, "Start limit reached ({$limit} per {$hours} hours).", 'practice_start_limit'); // the envelope shows the generic 429 message; `reason` is the signal
        }
    }

    /** The attempt this start key already produced (409 when the key was used for another exam or mode). */
    private function replayFor(User $user, string $key, ExamSet $set, ExamMode $mode): ?ExamAttempt
    {
        $attempt = ExamAttempt::query()->where('user_id', $user->id)->where('start_key', $key)->with('version')->first();
        if ($attempt === null) {
            return null;
        }
        if ($attempt->version->exam_set_id !== $set->id || $attempt->mode !== $mode) {
            throw ApiProblemException::conflict('idempotency_key_reuse', 'This Idempotency-Key was already used for a different exam or mode.');
        }

        return $attempt;
    }

    /** The user's IN_PROGRESS attempt of this exam SET and mode, whatever version it started on (it keeps its own). */
    private function activeFor(User $user, ExamSet $set, ExamMode $mode): ?ExamAttempt
    {
        $attempt = ExamAttempt::query()->where('user_id', $user->id)
            ->whereIn('exam_version_id', ExamVersion::query()->select('id')->where('exam_set_id', $set->id))
            ->where('mode', $mode->value)->where('status', AttemptStatus::IN_PROGRESS->value)->orderByDesc('id')->first();

        if ($attempt !== null && $attempt->isPastGrace()) {
            // Overdue but not swept yet: end it now so a new start never races a zombie attempt.
            $this->state->expireIfDue($attempt);

            return null;
        }

        return $attempt;
    }

    /** The tab that starts or restarts claims the attempt (only while it is still running). */
    private function claim(ExamAttempt $attempt, string $clientId): ExamAttempt
    {
        if ($attempt->status === AttemptStatus::IN_PROGRESS && ! $attempt->isPastGrace()) {
            $attempt->recordActivity(now());
            $attempt->forceFill(['active_client_id' => $clientId])->save();
        }

        return $attempt;
    }
    /**
     * Part labels and distinct question types (in authoring order) of the given versions, in one query: what a catalog
     * card shows ("Part 2", "True/False/Not Given, Matching headings").
     *
     * @param  list<int>  $versionIds
     * @return array<int, array{parts: list<string>, question_types: list<string>}>
     */
    private function outlineRows(array $versionIds): array
    {
        if ($versionIds === []) {
            return [];
        }
        $rows = DB::table('exam_items')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->join('question_groups', 'question_groups.id', '=', 'exam_items.question_group_id')
            ->whereIn('exam_sections.exam_version_id', $versionIds)
            ->orderBy('exam_sections.position')->orderBy('exam_parts.position')->orderBy('exam_items.position')
            ->get(['exam_sections.exam_version_id as version_id', 'exam_parts.label as label', 'question_groups.question_type as type']);
        $out = [];
        foreach ($rows as $r) {
            $out[$r->version_id]['parts'][$r->label] = true;
            $out[$r->version_id]['question_types'][$r->type] = true;
        }

        return array_map(fn ($o) => ['parts' => array_keys($o['parts']), 'question_types' => array_keys($o['question_types'])], $out);
    }
}
