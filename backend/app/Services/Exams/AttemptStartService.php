<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Models\EntitlementUsage;
use App\Models\ExamAttempt;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\Passage;
use App\Models\User;
use App\Services\Entitlements\EntitlementDeniedException;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Catalog rules and attempt start (EXAM_ENGINE_ARCHITECTURE section 8). The attempt row is the idempotency owner of
 * the charge: inside ONE transaction the user row is locked (parallel starts of one user are serialized), a repeated
 * start key or an existing IN_PROGRESS attempt of the same exam and mode is returned instead of a new one, and only a
 * newly inserted attempt calls EntitlementService::consume with the server-derived key `attempt:{public_id}`.
 * A denial throws inside the transaction, so no attempt row survives. Resume and replay never charge.
 * An IN_PROGRESS attempt is matched per exam SET and mode (not per version): a republish while one is running resumes it.
 */
class AttemptStartService
{
    /** Single-scope attempts of these set kinds (and of the skills in `servedSkills()`). */
    public const SUPPORTED_MODES = [ExamMode::PRACTICE, ExamMode::PART_TEST];

    /** @return list<Skill> skills served to students now (`exam.served_skills`) */
    public static function servedSkills(): array
    {
        return array_values(array_filter(array_map(fn ($s) => Skill::tryFrom((string) $s), (array) config('exam.served_skills'))));
    }

    public function __construct(
        private readonly EntitlementService $entitlements,
        private readonly AttemptStateService $state,
    ) {}

    /** @return Builder<ExamSet> published, non-archived sets of the supported scope */
    public function catalogQuery(): Builder
    {
        return ExamSet::query()->visibleToStudents()
            ->whereIn('kind', array_map(fn (ExamMode $m) => $m->value, self::SUPPORTED_MODES))
            ->whereIn('skill', array_map(fn (Skill $s) => $s->value, self::servedSkills()));
    }

    /**
     * Effective configuration, entitlement feature key and cost for a set's current version and mode. A single-section
     * version also applies that section's override (the attempt is single-scope).
     *
     * @return array{config: array<string, mixed>, feature: string, cost: int}
     */
    public function requirement(ExamVersion $version, ExamMode $mode, Skill $skill): array
    {
        $version->loadMissing('sections');
        $section = $version->sections->count() === 1 ? $version->sections->first() : null;
        $config = ExamConfig::resolve($mode, $version->config, $section?->config, $skill);

        return [
            'config' => $config,
            'feature' => self::featureFor($mode, $skill),
            'cost' => (int) ($config['entitlement']['cost'] ?? 0),
        ];
    }

    /** Entitlement feature key: `practice` for Practice, the skill key for a Part Test. */
    public static function featureFor(ExamMode $mode, Skill $skill): string
    {
        return $mode === ExamMode::PRACTICE ? 'practice' : strtolower($skill->value);
    }

    /**
     * Sets the `catalog` attribute (question count, live entitlement access, the user's IN_PROGRESS attempt and, for
     * the detail, the resolved config and time limit) that StudentExamResource reads. Sets need `currentVersion`.
     *
     * @param  iterable<ExamSet>  $sets
     */
    public function annotate(User $user, iterable $sets, bool $detailed = false): void
    {
        $sets = collect($sets);
        $versionIds = $sets->pluck('current_version_id')->filter()->all();
        $counts = DB::table('exam_items')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->whereIn('exam_sections.exam_version_id', $versionIds)->whereNotNull('exam_items.number_start')
            ->groupBy('exam_sections.exam_version_id')
            ->selectRaw('exam_sections.exam_version_id as version_id, SUM(exam_items.number_end - exam_items.number_start + 1) as total')
            ->pluck('total', 'version_id');
        // Any IN_PROGRESS attempt of the set (an older version too, after a republish); the highest id wins.
        $active = ExamAttempt::query()->where('user_id', $user->id)->where('status', AttemptStatus::IN_PROGRESS->value)
            ->whereIn('exam_version_id', ExamVersion::query()->select('id')->whereIn('exam_set_id', $sets->pluck('id')->all()))
            ->with('version:id,exam_set_id')->orderBy('id')->get()
            ->mapWithKeys(fn (ExamAttempt $a) => [$a->version->exam_set_id.':'.$a->mode->value => $a->public_id]);

        $allowed = [];
        $trials = $this->entitlements->trialsFor($user);
        foreach ($sets as $set) {
            $version = $set->currentVersion;
            $req = $this->requirement($version, $set->kind, $set->skill);
            $memo = $req['feature'].':'.$req['cost'];
            $allowed[$memo] ??= $this->entitlements->canAccess($user, $req['feature'], $req['cost']);
            $trial = $trials[$set->skill->value] ?? null;
            $via = $allowed[$memo] ? 'PACKAGE' : ($trial !== null && $trial['remaining'] > 0 ? 'TRIAL' : null);

            $catalog = [
                'question_count' => (int) ($counts[$version->id] ?? 0),
                'access' => [
                    'allowed' => $via !== null, 'feature_key' => $req['feature'], 'cost' => $req['cost'], 'via' => $via,
                    'trial_remaining' => $trial['remaining'] ?? null, 'trial_total' => $trial['total'] ?? null,
                ],
                'active_attempt_id' => $active[$set->id.':'.$set->kind->value] ?? null,
            ];
            if ($detailed) {
                $catalog += ['config' => $req['config'], 'time_limit_seconds' => $this->timeLimitSeconds($version, $req['config'], $set->skill)];
            }
            $set->setAttribute('catalog', $catalog);
        }
    }

    /**
     * Hard time limit in seconds, or null when the timer is advisory. `timer.seconds` wins; otherwise the total audio
     * length plus `timer.review_seconds` when every audio length is known; otherwise the configured skill default.
     */
    public function timeLimitSeconds(ExamVersion $version, array $config, Skill $skill): ?int
    {
        $timer = (array) ($config['timer'] ?? []);
        if (! ($timer['enforced'] ?? false) || ($timer['scope'] ?? 'none') === 'none') {
            return null;
        }
        if (is_int($timer['seconds'] ?? null)) {
            return $timer['seconds'];
        }

        $partPassages = DB::table('exam_parts')->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $version->id)->whereNotNull('exam_parts.passage_id')->pluck('exam_parts.passage_id');
        $durations = Passage::query()->whereIn('passages.id', $partPassages)->whereNotNull('audio_asset_id')
            ->join('media_assets', 'media_assets.id', '=', 'passages.audio_asset_id')->pluck('media_assets.duration_ms');
        if ($durations->isNotEmpty() && $durations->every(fn ($ms) => $ms !== null && $ms > 0)) {
            return (int) ceil($durations->sum() / 1000) + (int) ($timer['review_seconds'] ?? 0);
        }

        return (int) config('exam.section_seconds.'.$skill->value);
    }

    /**
     * @throws ApiProblemException 403 entitlement_required, 409 mode_not_allowed / idempotency_key_reuse
     */
    public function start(User $user, ExamSet $set, ExamMode $mode, ?string $key, string $clientId): AttemptStartResult
    {
        $version = $set->currentVersion;
        if ($version === null || $mode !== $set->kind || ! in_array($mode->value, (array) $version->allowed_modes, true)) {
            throw ApiProblemException::conflict('mode_not_allowed', 'This exam cannot be started in that mode.');
        }
        $key ??= (string) Str::ulid();

        if ($found = $this->replayFor($user, $key, $set, $mode)) {
            return new AttemptStartResult($this->claim($found, $clientId), replayed: true);
        }
        if ($found = $this->activeFor($user, $set, $mode)) {
            return new AttemptStartResult($this->claim($found, $clientId), resumed: true);
        }

        try {
            return DB::transaction(function () use ($user, $set, $version, $mode, $key, $clientId) {
                // Serialize this user's starts: after the lock, committed rows of a parallel start are visible.
                User::query()->whereKey($user->id)->lockForUpdate()->first();
                if ($found = $this->replayFor($user, $key, $set, $mode)) {
                    return new AttemptStartResult($this->claim($found, $clientId), replayed: true);
                }
                if ($found = $this->activeFor($user, $set, $mode)) {
                    return new AttemptStartResult($this->claim($found, $clientId), resumed: true);
                }

                return new AttemptStartResult($this->create($user, $version, $set->skill, $mode, $key, $clientId));
            }, 3); // deadlock retries (a no-op when nested in a caller's transaction)
        } catch (UniqueConstraintViolationException $e) {
            // Defence in depth behind the user lock: the twin request won the (user_id, start_key) insert.
            if ($found = $this->replayFor($user, $key, $set, $mode)) {
                return new AttemptStartResult($this->claim($found, $clientId), replayed: true);
            }
            throw $e;
        }
    }

    private function create(User $user, ExamVersion $version, Skill $skill, ExamMode $mode, string $key, string $clientId): ExamAttempt
    {
        $req = $this->requirement($version, $mode, $skill);
        // Gate-only (cost 0) start: a paid entitlement covering the feature opens it (capped, no usage row); without one
        // the start is charged to the skill's trial below.
        $gateOnly = $req['cost'] < 1 && $this->entitlements->canAccess($user, $req['feature'], 0);
        if ($gateOnly) {
            $this->assertPracticeStartCap($user);
        }
        $now = now();
        $seconds = $this->timeLimitSeconds($version, $req['config'], $skill);

        $attempt = ExamAttempt::create([
            'user_id' => $user->id,
            'exam_version_id' => $version->id,
            'mode' => $mode,
            'status' => AttemptStatus::IN_PROGRESS,
            'result_status' => ResultStatus::PENDING,
            'config_snapshot' => $req['config'],
            'start_key' => $key,
            'active_client_id' => $clientId,
            'started_at' => $now,
            'deadline_at' => $seconds !== null ? $now->copy()->addSeconds($seconds) : null,
            'last_activity_at' => $now,
        ]);

        if (! $gateOnly) {
            $usageKey = 'attempt:'.$attempt->public_id;
            // Charge order: the paid entitlement (cost > 0 only), else 1 attempt of the skill's trial, else denied.
            try {
                if ($req['cost'] < 1) {
                    throw new EntitlementDeniedException; // Practice without a paid gate goes straight to the trial
                }
                $feature = $req['feature'];
                $entitlement = $this->entitlements->consume($user, $feature, $usageKey, 'exam_attempt', $attempt->id, $req['cost']);
            } catch (EntitlementDeniedException) {
                try {
                    $feature = EntitlementService::trialFeature($skill);
                    $entitlement = $this->entitlements->consume($user, $feature, $usageKey, 'exam_attempt', $attempt->id, 1);
                } catch (EntitlementDeniedException) {
                    throw self::entitlementRequired();
                }
            }
            $usage = EntitlementUsage::query()->where('user_id', $user->id)->where('idempotency_key', $usageKey)->where('feature_key', $feature)->firstOrFail();
            $attempt->forceFill(['entitlement_id' => $entitlement->id, 'entitlement_usage_id' => $usage->id])->save();
        }

        return $attempt;
    }

    /**
     * Paid gate-only (cost 0) start: the user may begin at most `exam.attempt.practice_start_limit` such attempts per
     * rolling `practice_start_window_hours` (429). Runs inside the user lock, so parallel starts cannot slip past the cap.
     */
    private function assertPracticeStartCap(User $user): void
    {
        $limit = (int) config('exam.attempt.practice_start_limit', 30);
        $hours = (int) config('exam.attempt.practice_start_window_hours', 24);
        if ($limit > 0 && ExamAttempt::query()->where('user_id', $user->id)->whereNull('entitlement_usage_id')
            ->where('started_at', '>=', now()->subHours($hours))->count() >= $limit) {
            throw new ApiProblemException(429, "Practice start limit reached ({$limit} per {$hours} hours).", 'practice_start_limit'); // the envelope shows the generic 429 message; `reason` is the signal
        }
    }

    public static function entitlementRequired(): ApiProblemException
    {
        return new ApiProblemException(403, 'You need an active package that includes this feature to start.', 'entitlement_required', [
            'links' => ['packages' => '/packages'],
        ]);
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
            $this->state->assertStillEntitled($attempt);
            $attempt->forceFill(['active_client_id' => $clientId, 'last_activity_at' => now()])->save();
        }

        return $attempt;
    }
}
