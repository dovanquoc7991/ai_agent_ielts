<?php

namespace Tests\Feature\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Models\ExamAttempt;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Library card support: catalog `time_limit_seconds` / `unfinished`, restart on start, `counted` history filter. */
class AttemptRestartAndCatalogTest extends AttemptTestCase
{
    private function catalogItem(User $user, string $slug): array
    {
        return collect($this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data'))->firstWhere('slug', $slug);
    }

    private function restart(User $user, ?string $key = null, string $client = self::CLIENT_A)
    {
        $headers = $key !== null ? ['Idempotency-Key' => $key] : [];

        return $this->actingAs($user)->postJson('/api/v1/exams/'.$this->set->slug.'/attempts', [
            'mode' => $this->set->kind->value, 'client_id' => $client, 'restart' => true,
        ], $headers);
    }

    // ---- Catalog fields --------------------------------------------------------------------------------------------

    public function test_time_limit_seconds_matches_the_started_attempt_deadline_on_list_and_detail(): void
    {
        $timer = ['PART_TEST' => ['timer' => ['enforced' => true, 'scope' => 'part', 'review_seconds' => 30]]];
        $this->makeExam(ExamMode::PART_TEST, $timer, 'timed-set', audioMs: 60000);
        $user = $this->student();

        $item = $this->catalogItem($user, 'timed-set');
        $this->assertSame(90, $item['time_limit_seconds']); // 60 s audio + 30 s review
        $this->actingAs($user)->getJson('/api/v1/exams/timed-set')->assertOk()->assertJsonPath('data.time_limit_seconds', 90);

        $id = $this->begin($user);
        $attempt = $this->attemptModel($id);
        $this->assertSame($item['time_limit_seconds'], (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_time_limit_seconds_is_null_when_untimed(): void
    {
        $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['timer' => ['scope' => 'none', 'enforced' => false]]], 'untimed-set');
        $this->assertNull($this->catalogItem($this->student(), 'untimed-set')['time_limit_seconds']);
    }

    public function test_a_skill_test_is_timed_by_its_skill_section_default(): void
    {
        // SKILL_TEST: section timer of the set's skill (exam.section_seconds), not the audio length.
        $this->makeExam(ExamMode::SKILL_TEST, [], 'skill-set', audioMs: 60000);
        $user = $this->student();
        $this->assertSame(1800, $this->catalogItem($user, 'skill-set')['time_limit_seconds']);

        $attempt = $this->attemptModel($this->begin($user));
        $this->assertSame(1800, (int) $attempt->started_at->diffInSeconds($attempt->deadline_at));
    }

    public function test_unfinished_is_null_below_the_threshold_and_populated_once_counted(): void
    {
        $this->makeExam(ExamMode::PART_TEST, [], 'unfinished-set');
        $user = $this->student();
        $this->assertNull($this->catalogItem($user, 'unfinished-set')['unfinished']);

        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(1, 'nine')])->assertOk(); // 1 of 11: not counted
        $item = $this->catalogItem($user, 'unfinished-set');
        $this->assertNull($item['unfinished']);
        $this->assertSame($id, $item['active_attempt_id']);

        $this->putAnswers($user, $id, [$this->answer(2, 'mondays', 2)])->assertOk();
        $item = $this->catalogItem($user, 'unfinished-set');
        $this->assertSame(['attempt_id' => $id, 'answered' => 2, 'total' => 11], $item['unfinished']);
        $this->assertSame($id, $item['active_attempt_id']);
        $detail = $this->actingAs($user)->getJson('/api/v1/exams/unfinished-set')->assertOk();
        $detail->assertJsonPath('data.unfinished.answered', 2)->assertJsonPath('data.unfinished.total', 11);

        // Another user never sees it.
        $this->assertNull($this->catalogItem($this->student(), 'unfinished-set')['unfinished']);
    }

    public function test_catalog_query_count_does_not_grow_with_the_number_of_sets(): void
    {
        $user = $this->student();
        $timer = ['PART_TEST' => ['timer' => ['enforced' => true, 'scope' => 'part', 'review_seconds' => 30]]];
        $this->makeExam(ExamMode::PART_TEST, $timer, 'set-1');
        $this->begin($user);
        $this->putAnswers($user, $this->attemptModel($this->actingAs($user)->getJson('/api/v1/exams')->json('data.0.active_attempt_id'))->public_id, [$this->answer(1, 'a'), $this->answer(2, 'b', 2)]);

        $count = function () use ($user): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAs($user)->getJson('/api/v1/exams')->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };
        $one = $count();

        foreach (['set-2', 'set-3', 'set-4'] as $slug) {
            $this->makeExam(ExamMode::PART_TEST, $timer, $slug);
            $this->begin($user);
        }
        $this->assertCount(4, $this->actingAs($user)->getJson('/api/v1/exams')->json('data'));
        $this->assertSame($one, $count(), 'catalog query count must not depend on the number of sets');
    }

    // ---- Restart ---------------------------------------------------------------------------------------------------

    public function test_restart_abandons_the_running_attempt_and_creates_a_new_one(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $old = $this->begin($user);
        $this->putAnswers($user, $old, [$this->answer(1, 'nine'), $this->answer(2, 'mondays', 2)])->assertOk();
        $counted = $this->attemptModel($old)->counted_at;

        $res = $this->restart($user)->assertCreated()->assertJsonPath('meta.resumed', false);
        $new = $res->json('data.id');
        $this->assertNotSame($old, $new);

        $oldModel = $this->attemptModel($old);
        $this->assertSame(AttemptStatus::ABANDONED, $oldModel->status);
        $this->assertSame('PENDING', $oldModel->result_status->value);
        $this->assertTrue($counted->equalTo($oldModel->counted_at), 'an abandoned counted attempt stays counted');
        $this->assertSame(0, $oldModel->scoringRecords()->count());
        $this->assertSame(AttemptStatus::IN_PROGRESS, $this->attemptModel($new)->status);
        $this->assertNull($this->attemptModel($new)->counted_at);
        $this->actingAs($user)->getJson("/api/v1/attempts/$old/result")->assertNotFound();

        // The abandoned attempt is closed for writes, submit and audio.
        $this->putAnswers($user, $old, [$this->answer(3, 'green', 3)])->assertConflict()->assertJsonPath('reason', 'attempt_closed');
        $this->submitAttempt($user, $old, ['client_id' => self::CLIENT_A])->assertConflict();
        $this->actingAs($user)->postJson("/api/v1/attempts/$old/media/{$this->audio->public_id}/grant", ['client_id' => self::CLIENT_A])->assertConflict();

        // Catalog now points at the new attempt, with nothing unfinished.
        $item = $this->catalogItem($user, $this->set->slug);
        $this->assertSame($new, $item['active_attempt_id']);
        $this->assertNull($item['unfinished']);
    }

    public function test_restart_without_an_existing_attempt_is_a_normal_start(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $this->restart($user)->assertCreated()->assertJsonPath('meta.resumed', false);
        $this->assertSame(1, ExamAttempt::query()->where('user_id', $user->id)->count());
    }

    public function test_a_quota_refusal_on_restart_keeps_the_old_attempt_running(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create(); // FREE: 5 part tests per month
        $old = $this->begin($user);
        // 4 other counted attempts + this open one = 5 = limit: a NEW attempt is refused.
        ExamAttempt::factory()->count(4)->create([
            'user_id' => $user->id, 'exam_version_id' => $this->version->id, 'mode' => ExamMode::PART_TEST,
            'status' => 'SUBMITTED', 'started_at' => now()->subDay(), 'counted_at' => now(),
        ]);
        $this->putAnswers($user, $old, [$this->answer(1, 'nine'), $this->answer(2, 'mondays', 2)])->assertOk(); // counted -> used 6 incl. it

        $this->restart($user)->assertForbidden()->assertJsonPath('reason', 'quota_exceeded');
        $this->assertSame(AttemptStatus::IN_PROGRESS, $this->attemptModel($old)->status);
        $this->putAnswers($user, $old, [$this->answer(3, 'green', 3)])->assertOk();
    }

    public function test_replaying_the_restart_key_returns_the_new_attempt_and_abandons_nothing_more(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $old = $this->begin($user);
        $new = $this->restart($user, 'restart-key-1')->assertCreated()->json('data.id');

        $replay = $this->restart($user, 'restart-key-1')->assertOk()->assertHeader('Idempotent-Replayed', 'true');
        $this->assertSame($new, $replay->json('data.id'));
        $this->assertSame(AttemptStatus::IN_PROGRESS, $this->attemptModel($new)->status);
        $this->assertSame(AttemptStatus::ABANDONED, $this->attemptModel($old)->status);
    }

    public function test_restart_only_touches_the_callers_own_attempt(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $alice = $this->student();
        $bob = $this->student();
        $aliceAttempt = $this->begin($alice);

        $this->restart($bob)->assertCreated();
        $this->assertSame(AttemptStatus::IN_PROGRESS, $this->attemptModel($aliceAttempt)->status);
    }

    public function test_restart_must_be_boolean(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->actingAs($this->student())->postJson('/api/v1/exams/'.$this->set->slug.'/attempts', [
            'mode' => 'PART_TEST', 'client_id' => self::CLIENT_A, 'restart' => 'maybe',
        ])->assertUnprocessable();
    }

    // ---- counted filter --------------------------------------------------------------------------------------------

    public function test_the_attempt_list_counted_filter_returns_only_counted_attempts(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $uncounted = $this->begin($user);
        $this->putAnswers($user, $uncounted, [$this->answer(1, 'nine')])->assertOk();
        $this->actingAs($user)->postJson("/api/v1/attempts/$uncounted/submit", ['client_id' => self::CLIENT_A]); // counts on submit
        $open = $this->begin($user, 'second-key-1');
        $this->putAnswers($user, $open, [$this->answer(1, 'nine')])->assertOk();
        $this->restart($user, 'third-key-1')->assertCreated(); // abandons $open (still below 10%, never counted)

        $all = $this->actingAs($user)->getJson('/api/v1/attempts')->assertOk()->json('data');
        $this->assertCount(3, $all);
        $counted = $this->actingAs($user)->getJson('/api/v1/attempts?counted=1&status=IN_PROGRESS')->assertOk()->json('data');
        $this->assertCount(0, $counted);
        $counted = $this->actingAs($user)->getJson('/api/v1/attempts?counted=1')->assertOk()->json('data');
        $this->assertSame([$uncounted], array_column($counted, 'id'));
        $this->actingAs($user)->getJson('/api/v1/attempts?counted=maybe')->assertUnprocessable();
    }
}
