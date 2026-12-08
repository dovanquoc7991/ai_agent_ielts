<?php

namespace Tests\Feature\Schedule;

use App\Models\StudySession;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Testing\TestResponse;

class StudySessionTest extends ScheduleTestCase
{
    private const URL = '/api/v1/me/study-sessions';

    private function body(array $o = []): array
    {
        return $o + ['title' => 'Reading drill', 'starts_at' => '2026-12-11T09:00:00Z', 'ends_at' => '2026-12-11T10:00:00Z'];
    }

    private function mine(User $u, array $a = []): StudySession
    {
        return StudySession::factory()->create($a + ['user_id' => $u->id]);
    }

    private function range(string $from, string $to): string
    {
        return self::URL.'?from='.urlencode($from).'&to='.urlencode($to);
    }

    public function test_unauthenticated_is_401(): void
    {
        $this->getJson($this->range('2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z'))->assertStatus(401);
        $this->postJson(self::URL, $this->body())->assertStatus(401);
        $this->patchJson(self::URL.'/'.str_repeat('A', 26), [])->assertStatus(401);
        $this->deleteJson(self::URL.'/'.str_repeat('A', 26))->assertStatus(401);
    }

    public function test_not_onboarded_is_refused(): void
    {
        $this->actingAs(User::factory()->notOnboarded()->create());
        $this->postJson(self::URL, $this->body())->assertStatus(403);
    }

    public function test_crud_roundtrip_and_shape(): void
    {
        $u = $this->oldUser();
        $this->actingAs($u);
        $res = $this->postJson(self::URL, $this->body(['notes' => 'Focus on TFNG', 'starts_at' => '2026-12-11T16:00:00+07:00', 'ends_at' => '2026-12-11T17:00:00+07:00']))
            ->assertStatus(201)
            ->assertJsonStructure(['data' => ['id', 'title', 'starts_at', 'ends_at', 'notes']])
            ->assertJsonPath('data.title', 'Reading drill')
            ->assertJsonPath('data.starts_at', '2026-12-11T09:00:00+00:00')
            ->assertJsonPath('data.ends_at', '2026-12-11T10:00:00+00:00')
            ->assertJsonPath('data.notes', 'Focus on TFNG');
        $this->assertCount(5, $res->json('data'));
        $id = $res->json('data.id');
        $this->assertSame(26, strlen($id));

        $list = $this->getJson($this->range('2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z'))->assertOk();
        $list->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id);
        $this->assertStringContainsString('no-store', $list->headers->get('Cache-Control'));
        $this->assertStringContainsString('private', $list->headers->get('Cache-Control'));

        $this->patchJson(self::URL.'/'.$id, ['title' => 'Listening drill', 'notes' => null])
            ->assertOk()->assertJsonPath('data.title', 'Listening drill')->assertJsonPath('data.notes', null)
            ->assertJsonPath('data.starts_at', '2026-12-11T09:00:00+00:00');

        $this->deleteJson(self::URL.'/'.$id)->assertStatus(204);
        $this->assertDatabaseMissing('study_sessions', ['public_id' => $id]);
        $this->deleteJson(self::URL.'/'.$id)->assertStatus(404);
    }

    public function test_validation_rules(): void
    {
        $this->actingAs($this->oldUser());
        $this->postJson(self::URL, [])->assertStatus(422)->assertJsonValidationErrors(['title', 'starts_at', 'ends_at']);
        $this->postJson(self::URL, $this->body(['title' => str_repeat('a', 71)]))->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson(self::URL, $this->body(['title' => '   ']))->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson(self::URL, $this->body(['title' => str_repeat('a', 70), 'notes' => str_repeat('n', 500)]))->assertStatus(201);
        $this->postJson(self::URL, $this->body(['notes' => str_repeat('n', 501)]))->assertStatus(422)->assertJsonValidationErrors('notes');
        $this->postJson(self::URL, $this->body(['ends_at' => '2026-12-11T09:00:00Z']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->postJson(self::URL, $this->body(['ends_at' => '2026-12-11T08:00:00Z']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->postJson(self::URL, $this->body(['starts_at' => '2026-12-11T09:00:00']))->assertStatus(422)->assertJsonValidationErrors('starts_at');
        $this->postJson(self::URL, $this->body(['ends_at' => '2026-12-11']))->assertStatus(422)->assertJsonValidationErrors('ends_at');
    }

    public function test_tags_are_stripped(): void
    {
        $this->actingAs($this->oldUser());
        $this->postJson(self::URL, $this->body(['title' => '<b>Vocab</b><script>x</script>', 'notes' => '<i>hi</i> there']))
            ->assertStatus(201)->assertJsonPath('data.title', 'Vocabx')->assertJsonPath('data.notes', 'hi there');
    }

    public function test_patch_checks_end_against_stored_value(): void
    {
        $u = $this->oldUser();
        $this->actingAs($u);
        $s = $this->mine($u, ['starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);
        $this->patchJson(self::URL.'/'.$s->public_id, ['ends_at' => '2026-12-11T08:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->patchJson(self::URL.'/'.$s->public_id, ['starts_at' => '2026-12-11T10:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('ends_at');
        $this->patchJson(self::URL.'/'.$s->public_id, ['starts_at' => '2026-12-11T09:30:00Z'])->assertOk();
        $this->patchJson(self::URL.'/'.$s->public_id, ['title' => str_repeat('a', 71)])->assertStatus(422);
    }

    public function test_range_rules_overlap_and_order(): void
    {
        $u = $this->oldUser();
        $this->actingAs($u);
        $this->getJson(self::URL)->assertStatus(422)->assertJsonValidationErrors(['from', 'to']);
        $this->getJson($this->range('2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z'))->assertStatus(422)->assertJsonValidationErrors('to');
        $this->getJson($this->range('2026-12-01', '2026-12-05'))->assertStatus(422)->assertJsonValidationErrors(['from', 'to']);
        $this->getJson($this->range('2026-10-01T00:00:00Z', '2026-12-04T00:00:00Z'))->assertStatus(422)->assertJsonValidationErrors('to');
        $this->getJson($this->range('2026-10-01T00:00:00Z', '2026-12-02T00:00:00Z'))->assertOk();

        $late = $this->mine($u, ['title' => 'late', 'starts_at' => '2026-12-12 09:00:00', 'ends_at' => '2026-12-12 10:00:00']);
        $early = $this->mine($u, ['title' => 'early', 'starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);
        $straddle = $this->mine($u, ['title' => 'straddle', 'starts_at' => '2026-12-10 23:00:00', 'ends_at' => '2026-12-11 01:00:00']);
        $this->mine($u, ['title' => 'outside', 'starts_at' => '2026-12-20 09:00:00', 'ends_at' => '2026-12-20 10:00:00']);
        $this->mine($u, ['title' => 'ends at from', 'starts_at' => '2026-12-10 22:00:00', 'ends_at' => '2026-12-11 00:00:00']);

        $ids = $this->getJson($this->range('2026-12-11T00:00:00Z', '2026-12-13T00:00:00Z'))->assertOk()->json('data.*.id');
        $this->assertSame([$straddle->public_id, $early->public_id, $late->public_id], $ids);
    }

    public function test_owner_isolation(): void
    {
        $a = $this->oldUser();
        $b = $this->oldUser();
        $s = $this->mine($a, ['starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);
        $this->actingAs($b);
        $this->getJson($this->range('2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z'))->assertOk()->assertJsonCount(0, 'data');
        $this->patchJson(self::URL.'/'.$s->public_id, ['title' => 'hijack'])->assertStatus(404);
        $this->deleteJson(self::URL.'/'.$s->public_id)->assertStatus(404);
        $this->assertDatabaseHas('study_sessions', ['id' => $s->id, 'title' => $s->title]);
    }

    private function assertConflict(TestResponse $res, string $kind, string $title, string $start, string $end): void
    {
        $res->assertStatus(422)->assertJsonPath('reason', 'schedule_conflict')->assertJsonPath('code', 'validation_failed');
        $this->assertSame(['kind' => $kind, 'title' => $title, 'starts_at' => $start, 'ends_at' => $end], $res->json('conflict'));
    }

    public function test_overlapping_an_own_session_is_refused_and_touching_times_are_allowed(): void
    {
        $u = $this->oldUser();
        $this->actingAs($u);
        $this->mine($u, ['title' => 'Vocab', 'starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);

        // partial from the left, partial from the right, inside, around, identical
        foreach ([['08:30', '09:01'], ['09:59', '11:00'], ['09:15', '09:45'], ['08:00', '11:00'], ['09:00', '10:00']] as [$from, $to]) {
            $res = $this->postJson(self::URL, $this->body(['starts_at' => "2026-12-11T$from:00Z", 'ends_at' => "2026-12-11T$to:00Z"]));
            $this->assertConflict($res, 'study', 'Vocab', '2026-12-11T09:00:00+00:00', '2026-12-11T10:00:00+00:00');
        }
        $this->assertSame(1, $u->studySessions()->count());

        $this->postJson(self::URL, $this->body(['starts_at' => '2026-12-11T08:00:00Z', 'ends_at' => '2026-12-11T09:00:00Z']))->assertStatus(201);
        $this->postJson(self::URL, $this->body(['starts_at' => '2026-12-11T10:00:00Z', 'ends_at' => '2026-12-11T11:00:00Z']))->assertStatus(201);
    }

    public function test_overlapping_an_enrolled_course_session_is_refused_and_the_earliest_conflict_is_reported(): void
    {
        $u = $this->oldUser();
        $this->actingAs($u);
        $this->courseWithSession($u, '2026-12-11 09:00:00', '2026-12-11 10:00:00', ['title' => 'Speaking']);

        $this->assertConflict($this->postJson(self::URL, $this->body()), 'course', 'Speaking · Lesson 1', '2026-12-11T09:00:00+00:00', '2026-12-11T10:00:00+00:00');
        $this->assertSame(0, $u->studySessions()->count());
        $this->postJson(self::URL, $this->body(['starts_at' => '2026-12-11T10:00:00Z', 'ends_at' => '2026-12-11T11:00:00Z']))->assertStatus(201);

        $this->mine($u, ['title' => 'Early', 'starts_at' => '2026-12-11 08:00:00', 'ends_at' => '2026-12-11 08:30:00']);
        $this->assertConflict($this->postJson(self::URL, $this->body(['starts_at' => '2026-12-11T08:00:00Z'])), 'study', 'Early', '2026-12-11T08:00:00+00:00', '2026-12-11T08:30:00+00:00');
    }

    public function test_other_users_unenrolled_unpublished_courses_exams_and_events_never_block(): void
    {
        $u = $this->oldUser();
        $other = $this->oldUser();
        $this->mine($other, ['starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);
        $this->courseWithSession($other, '2026-12-11 09:00:00', '2026-12-11 10:00:00'); // $u is not enrolled
        $this->courseWithSession($u, '2026-12-11 09:00:00', '2026-12-11 10:00:00', ['status' => 'DRAFT']);
        $this->courseWithSession($u, '2026-12-11 09:00:00', '2026-12-11 10:00:00', ['status' => 'ARCHIVED']);
        $this->courseWithSession($u, '2026-12-11 09:00:00', '2026-12-11 10:00:00')->course->delete();
        $this->publishedExam('2026-12-11 09:00:00', '2026-12-11 10:00:00');
        $this->event('2026-12-11 09:00:00', '2026-12-11 10:00:00');

        $this->actingAs($u)->postJson(self::URL, $this->body())->assertStatus(201);
    }

    public function test_update_checks_overlap_only_when_a_time_changes(): void
    {
        $u = $this->oldUser();
        $this->actingAs($u);
        $a = $this->mine($u, ['title' => 'A', 'starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);
        $b = $this->mine($u, ['title' => 'B', 'starts_at' => '2026-12-11 09:30:00', 'ends_at' => '2026-12-11 10:30:00']); // already overlapping
        $c = $this->mine($u, ['title' => 'C', 'starts_at' => '2026-12-11 12:00:00', 'ends_at' => '2026-12-11 13:00:00']);

        // Text edits, also when the unchanged times are sent again (in another offset).
        $this->patchJson(self::URL.'/'.$b->public_id, ['title' => 'B2', 'notes' => 'n'])->assertOk();
        $this->patchJson(self::URL.'/'.$b->public_id, ['title' => 'B3', 'starts_at' => '2026-12-11T16:30:00+07:00', 'ends_at' => '2026-12-11T17:30:00+07:00'])->assertOk();

        // Moving into a conflict is refused and changes nothing.
        $res = $this->patchJson(self::URL.'/'.$c->public_id, ['title' => 'moved', 'starts_at' => '2026-12-11T10:15:00Z']);
        $this->assertConflict($res, 'study', 'B3', '2026-12-11T09:30:00+00:00', '2026-12-11T10:30:00+00:00');
        $this->assertSame(['C', '2026-12-11 12:00:00'], [$c->fresh()->title, $c->fresh()->starts_at->toDateTimeString()]);

        // A session never conflicts with itself; an old overlapping one can be moved to a free slot.
        $this->patchJson(self::URL.'/'.$c->public_id, ['starts_at' => '2026-12-11T12:30:00Z'])->assertOk();
        $this->patchJson(self::URL.'/'.$b->public_id, ['starts_at' => '2026-12-11T10:00:00Z', 'ends_at' => '2026-12-11T11:00:00Z'])->assertOk();
        $this->patchJson(self::URL.'/'.$a->public_id, ['ends_at' => '2026-12-11T10:01:00Z'])->assertStatus(422)->assertJsonPath('reason', 'schedule_conflict');
    }

    public function test_writes_lock_the_owner_row_before_checking_for_overlaps(): void
    {
        $u = $this->oldUser();
        $s = $this->mine($u, ['starts_at' => '2026-12-11 09:00:00', 'ends_at' => '2026-12-11 10:00:00']);
        $this->actingAs($u);
        foreach ([['POST', self::URL, $this->body(['starts_at' => '2026-12-11T11:00:00Z', 'ends_at' => '2026-12-11T12:00:00Z'])],
            ['PATCH', self::URL.'/'.$s->public_id, ['starts_at' => '2026-12-11T08:00:00Z']]] as [$method, $url, $body]) {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->json($method, $url, $body)->assertSuccessful();
            $sql = array_column(DB::getQueryLog(), 'query');
            DB::disableQueryLog();
            $lock = array_key_first(array_filter($sql, fn (string $q) => str_contains($q, 'from `users`') && str_contains($q, 'for update')));
            $overlap = array_key_last(array_filter($sql, fn (string $q) => str_contains($q, 'from `course_sessions`')));
            $this->assertNotNull($lock, $method);
            $this->assertGreaterThan($lock, $overlap, $method);
        }
    }

    public function test_limit_of_1000_per_user(): void
    {
        $u = $this->oldUser();
        StudySession::factory()->count(1000)->create(['user_id' => $u->id]);
        $this->actingAs($u);
        $this->postJson(self::URL, $this->body())->assertStatus(422);
        $this->assertSame(1000, $u->studySessions()->count());
        $u->studySessions()->first()->delete(); // free one slot
        $this->postJson(self::URL, $this->body())->assertStatus(201);
        // another user is unaffected
        $this->actingAs($this->oldUser());
        $this->postJson(self::URL, $this->body())->assertStatus(201);
    }

    public function test_writes_are_throttled_with_a_dedicated_limiter(): void
    {
        $this->assertNotNull(RateLimiter::limiter('study-session-write'));
        $routes = collect(app('router')->getRoutes()->getRoutes())->filter(fn ($r) => str_starts_with($r->uri(), 'api/v1/me/study-sessions'));
        $this->assertCount(4, $routes);
        foreach ($routes as $r) {
            $this->assertSame($r->methods()[0] !== 'GET', in_array('throttle:study-session-write', $r->gatherMiddleware(), true));
        }
        $u = $this->oldUser();
        $this->actingAs($u);
        for ($i = 0; $i < 60; $i++) {
            $this->postJson(self::URL, [])->assertStatus(422);
        }
        $this->postJson(self::URL, [])->assertStatus(429);
    }

    public function test_not_in_schedule_and_cascades_on_user_delete(): void
    {
        $u = $this->oldUser();
        $s = $this->mine($u, ['starts_at' => '2026-12-10 12:15:00', 'ends_at' => '2026-12-10 13:00:00']);
        $this->actingAs($u);
        $this->getJson('/api/v1/me/schedule?from='.urlencode('2026-12-01T00:00:00Z').'&to='.urlencode('2026-12-31T00:00:00Z'))
            ->assertOk()->assertJsonCount(0, 'data');

        $u->forceDelete(); // users are soft-deleted; the foreign key cascades on a hard delete
        $this->assertDatabaseMissing('study_sessions', ['id' => $s->id]);
    }
}
