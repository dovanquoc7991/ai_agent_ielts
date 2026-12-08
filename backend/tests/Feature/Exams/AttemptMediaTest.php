<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\AttemptMediaPlay;
use App\Models\MediaAsset;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;

/** Listening audio play-once by default (Skill Test and Part Test), replay when a version allows it, signed grants and streaming (acceptance 1a and 4). */
class AttemptMediaTest extends AttemptTestCase
{
    private function grantMedia(User $user, string $attempt, string $media, string $client = self::CLIENT_A)
    {
        return $this->actingAs($user)->postJson("/api/v1/attempts/$attempt/media/$media/grant", ['client_id' => $client]);
    }

    public function test_part_test_audio_is_granted_once_and_the_second_grant_is_refused(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);

        $res = $this->grantMedia($user, $id, $this->audio->public_id)->assertOk();
        $res->assertJsonPath('data.replay_allowed', false)->assertJsonPath('data.pausable', false)
            ->assertJsonStructure(['data' => ['url', 'expires_at']])->assertHeader('Cache-Control', 'no-store, private');
        $this->assertStringStartsWith("/api/v1/attempts/$id/media/{$this->audio->public_id}/stream?", $res->json('data.url'));
        $this->assertEqualsWithDelta(now()->addSeconds(60 + 60)->timestamp, strtotime($res->json('data.expires_at')), 3, 'audio length + slack');
        $this->assertStringNotContainsString('exam-media', $res->getContent());

        $this->grantMedia($user, $id, $this->audio->public_id)->assertStatus(409)->assertJsonPath('reason', 'audio_already_played');
        $this->assertSame(1, AttemptMediaPlay::count());

        // A second tab that takes over the attempt cannot play it again either.
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk();
        $this->grantMedia($user, $id, $this->audio->public_id, self::CLIENT_B)->assertStatus(409)->assertJsonPath('reason', 'audio_already_played');
        $this->assertSame(1, AttemptMediaPlay::count());
    }

    public function test_the_play_once_key_is_per_attempt_so_a_retake_can_play_again(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $first = $this->begin($user, 'retake-play-01');
        $this->grantMedia($user, $first, $this->audio->public_id)->assertOk();
        $this->submitAttempt($user, $first)->assertOk();

        $second = $this->begin($user, 'retake-play-02');
        $this->grantMedia($user, $second, $this->audio->public_id)->assertOk();
        $this->assertSame(2, AttemptMediaPlay::count());
    }

    public function test_the_database_unique_key_makes_first_play_wins_atomic(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->attemptModel($this->begin($user));

        AttemptMediaPlay::create(['exam_attempt_id' => $id->id, 'media_asset_id' => $this->audio->id]);
        $this->expectException(UniqueConstraintViolationException::class);
        AttemptMediaPlay::create(['exam_attempt_id' => $id->id, 'media_asset_id' => $this->audio->id]);
    }

    public function test_a_version_can_allow_replay_in_a_skill_test_and_it_leaves_no_play_row(): void
    {
        $this->makeExam(ExamMode::SKILL_TEST, ['SKILL_TEST' => ['audio' => ['replay' => true, 'pausable' => true]]], slug: 'replay-skill');
        $user = User::factory()->create();
        $this->grant($user, ['skill']);
        $id = $this->begin($user);

        foreach (range(1, 3) as $_) {
            $this->grantMedia($user, $id, $this->audio->public_id)->assertOk()->assertJsonPath('data.replay_allowed', true)->assertJsonPath('data.pausable', true);
        }
        $this->assertSame(0, AttemptMediaPlay::count());
    }

    public function test_skill_test_audio_plays_once_by_default_like_a_real_test(): void
    {
        $this->makeExam(ExamMode::SKILL_TEST, slug: 'strict-skill');
        $user = User::factory()->create();
        $this->grant($user, ['skill']);
        $id = $this->begin($user);

        $this->grantMedia($user, $id, $this->audio->public_id)->assertOk()->assertJsonPath('data.replay_allowed', false)->assertJsonPath('data.pausable', false);
        $this->grantMedia($user, $id, $this->audio->public_id)->assertStatus(409)->assertJsonPath('reason', 'audio_already_played');
        $this->assertSame(1, AttemptMediaPlay::count());
    }

    public function test_images_are_granted_every_time_in_every_mode(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);

        $this->grantMedia($user, $id, $this->plan->public_id)->assertOk();
        $this->grantMedia($user, $id, $this->plan->public_id)->assertOk()->assertJsonPath('data.replay_allowed', false);
        $this->assertSame(0, AttemptMediaPlay::count());
    }

    public function test_media_outside_the_attempts_exam_is_not_found(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $stranger = MediaAsset::factory()->create();

        $this->grantMedia($user, $id, $stranger->public_id)->assertNotFound();
        $this->grantMedia($user, $id, '01ARZ3NDEKTSV4RRFFQ69G5FAV')->assertNotFound();
        $this->assertSame(0, AttemptMediaPlay::count());
    }

    public function test_grants_need_the_active_client_and_a_running_attempt(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 600]]]);
        $user = $this->student();
        $id = $this->begin($user);

        $this->grantMedia($user, $id, $this->audio->public_id, self::CLIENT_B)->assertStatus(409)->assertJsonPath('reason', 'attempt_taken_over');
        $this->assertSame(0, AttemptMediaPlay::count(), 'a refused grant does not burn the single play');

        $this->travel(700)->seconds();
        $this->grantMedia($user, $id, $this->audio->public_id)->assertStatus(409)->assertJsonPath('reason', 'attempt_expired');
        $this->assertSame(0, AttemptMediaPlay::count());
        $this->grantMedia($user, $id, $this->audio->public_id)->assertStatus(409)->assertJsonPath('reason', 'attempt_expired');
    }

    public function test_the_signed_url_streams_the_file_with_range_support_without_a_session(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $url = $this->grantMedia($user, $id, $this->audio->public_id)->json('data.url');

        $this->app['auth']->forgetGuards(); // the media element carries no session
        $full = $this->get($url)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('no-store', (string) $full->headers->get('Cache-Control'));
        $this->assertSame('audio/mpeg', $full->headers->get('Content-Type'));
        $this->assertSame('bytes', $full->headers->get('Accept-Ranges'));

        $part = $this->get($url, ['Range' => 'bytes=0-9'])->assertStatus(206);
        $this->assertSame('bytes 0-9/4096', $part->headers->get('Content-Range'));
        $this->assertSame(1, AttemptMediaPlay::count(), 'Range requests never create further grants');
    }

    public function test_tampered_or_expired_signed_urls_are_refused(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $url = $this->grantMedia($user, $id, $this->plan->public_id)->json('data.url');

        $this->get(preg_replace('/signature=[^&]+/', 'signature=deadbeef', $url))->assertForbidden();
        $this->get(strtok($url, '?'))->assertForbidden();
        $this->get(str_replace($this->plan->public_id, $this->audio->public_id, $url))->assertForbidden();

        $this->get($url)->assertOk();
        $this->travel(2)->hours();
        $this->get($url)->assertForbidden();
    }

    public function test_streaming_stops_once_the_attempt_ended(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);
        $url = $this->grantMedia($user, $id, $this->audio->public_id)->json('data.url');
        $this->submitAttempt($user, $id)->assertOk();

        $this->get($url)->assertNotFound();
    }

    public function test_another_users_attempt_cannot_get_a_grant(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $owner = $this->student();
        $id = $this->begin($owner);

        $this->grantMedia($this->student(), $id, $this->audio->public_id)->assertNotFound();
        $this->assertSame(0, AttemptMediaPlay::count());
    }
}
