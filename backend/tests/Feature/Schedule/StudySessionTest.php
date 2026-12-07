<?php

namespace Tests\Feature\Schedule;

use App\Models\StudySession;
use App\Models\User;
use Illuminate\Support\Facades\RateLimiter;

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

    public function test_not_in_schedule_or_notifications_and_cascades_on_user_delete(): void
    {
        $u = $this->oldUser();
        $s = $this->mine($u, ['starts_at' => '2026-12-10 12:15:00', 'ends_at' => '2026-12-10 13:00:00']);
        $this->actingAs($u);
        $this->getJson('/api/v1/me/schedule?from='.urlencode('2026-12-01T00:00:00Z').'&to='.urlencode('2026-12-31T00:00:00Z'))
            ->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/me/notifications')->assertOk()->assertJsonCount(0, 'data.items')->assertJsonPath('data.unread_count', 0);

        $u->forceDelete(); // users are soft-deleted; the foreign key cascades on a hard delete
        $this->assertDatabaseMissing('study_sessions', ['id' => $s->id]);
    }
}
