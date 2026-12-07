<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ExamSet;
use App\Models\ScoringRecord;
use App\Models\User;

/** Key protection, ownership, authorization matrix and the student catalog / admin attempt list. */
class AttemptSecurityTest extends AttemptTestCase
{
    /** Keys that must never appear in a response while an attempt is IN_PROGRESS. */
    private const FORBIDDEN_KEYS = [
        'correct_answers', 'accepted_answers', 'explanation', 'explanations', 'transcript', 'is_correct', 'marks_awarded',
        'normalized', 'is_primary', 'result', 'key', 'path', 'disk', 'sha256', 'original_name', 'storage_path', 'file_url',
        'admin_file_url', 'source', 'original_content_confirmed_at', 'uploaded_by', 'raw_score',
    ];

    /** Distinctive fixture secrets: answer keys, explanation text, transcript and storage details. */
    private function secrets(): array
    {
        return ['SECRET TRANSCRIPT TEXT', 'EXPLAIN-', 'front desk', 'Mondays', '9 am', $this->audio->path, $this->plan->path, $this->audio->sha256, 'exam-media/'];
    }

    private function walk(mixed $node, string $where, array &$seen = []): void
    {
        if (is_array($node)) {
            foreach ($node as $k => $v) {
                // `feedback.explanations` is a boolean config flag, not content: only non-boolean values are leaks.
                if (is_string($k) && ! is_bool($v)) {
                    $this->assertNotContains(strtolower($k), self::FORBIDDEN_KEYS, "forbidden key '$k' in $where");
                }
                $this->walk($v, $where);
            }
        }
    }

    private function assertNoLeak($response, string $where): void
    {
        // Laravel pagination adds links and meta (meta.path is the request URL, not a storage path).
        $this->walk(array_diff_key((array) $response->json(), ['links' => 1, 'meta' => 1]), $where);
        foreach ($this->secrets() as $secret) {
            $this->assertStringNotContainsString($secret, (string) $response->getContent(), "secret '$secret' leaked by $where");
        }
    }

    public function test_no_in_progress_response_contains_keys_explanations_transcripts_or_storage_paths(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $start = $this->startAttempt($user, key: 'leak-check-001')->assertCreated();
        $id = $start->json('data.id');
        $this->assertNoLeak($start, 'start');

        $this->assertNoLeak($this->startAttempt($user, key: 'leak-check-001')->assertOk(), 'start replay');
        $this->assertNoLeak($this->startAttempt($user, key: 'leak-check-002', client: self::CLIENT_B)->assertOk(), 'start resume');
        $this->assertNoLeak($this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk(), 'show');
        $this->assertNoLeak($this->actingAs($user)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertOk(), 'resume');
        $this->assertNoLeak($this->putAnswers($user, $id, [$this->answer(1, 'nine'), $this->answer(2, 'x', flagged: true)], self::CLIENT_B)->assertOk(), 'answers');
        $this->assertNoLeak($this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk(), 'show after save');
        $this->assertNoLeak($this->actingAs($user)->getJson('/api/v1/attempts')->assertOk(), 'history');
        $this->assertNoLeak($this->actingAs($user)->getJson('/api/v1/exams')->assertOk(), 'catalog');
        $this->assertNoLeak($this->actingAs($user)->getJson('/api/v1/exams/'.$this->set->slug)->assertOk(), 'catalog detail');
        $this->assertNoLeak($this->actingAs($user)->postJson("/api/v1/attempts/$id/media/{$this->audio->public_id}/grant", ['client_id' => self::CLIENT_B])->assertOk(), 'grant');
        $this->assertNoLeak($this->actingAs($user)->postJson("/api/v1/attempts/$id/media/{$this->plan->public_id}/grant", ['client_id' => self::CLIENT_B])->assertOk(), 'image grant');

        // Nothing is graded and no result exists while the attempt runs.
        $this->assertSame(0, ScoringRecord::count());
        $this->assertSame(0, AttemptAnswer::whereNotNull('is_correct')->count());
        $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertStatus(409);
    }

    public function test_the_student_content_has_the_exact_allowlisted_shape(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $data = $this->startAttempt($user)->assertCreated()->json('data');

        $this->assertEqualsCanonicalizing(
            ['id', 'mode', 'status', 'result_status', 'exam', 'config', 'started_at', 'deadline_at', 'submitted_at', 'expired_at', 'server_now', 'last_position', 'answers', 'content'],
            array_keys($data),
        );
        $this->assertEqualsCanonicalizing(['timer', 'navigation', 'feedback', 'audio', 'review', 'retry', 'autosave'], array_keys($data['config']));
        $question = $data['content']['sections'][0]['parts'][0]['items'][0]['group']['questions'][0];
        $this->assertEqualsCanonicalizing(['id', 'position', 'marks', 'slot_label', 'payload', 'number'], array_keys($question));
        $audio = $data['content']['sections'][0]['parts'][0]['passage']['audio'];
        $this->assertEqualsCanonicalizing(['id', 'kind', 'mime_type', 'duration_ms', 'width', 'height', 'alt_text'], array_keys($audio));
        $this->assertEqualsCanonicalizing(['id', 'skill', 'title', 'body', 'audio'], array_keys($data['content']['sections'][0]['parts'][0]['passage']));
    }

    public function test_another_user_cannot_see_or_act_on_an_attempt_and_nothing_changes(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $owner = $this->student();
        $id = $this->begin($owner);
        $this->putAnswers($owner, $id, [$this->answer(1, 'mine', 1)])->assertOk();
        $intruder = $this->student();

        $this->actingAs($intruder)->getJson("/api/v1/attempts/$id")->assertNotFound();
        $this->actingAs($intruder)->postJson("/api/v1/attempts/$id/resume", ['client_id' => self::CLIENT_B])->assertNotFound();
        $this->putAnswers($intruder, $id, [$this->answer(1, 'hacked', 9)])->assertNotFound();
        $this->putAnswers($intruder, $id, [$this->answer(1, 'hacked', 9)], self::CLIENT_A)->assertNotFound();
        $this->submitAttempt($intruder, $id)->assertNotFound();
        $this->actingAs($intruder)->getJson("/api/v1/attempts/$id/result")->assertNotFound();
        $this->actingAs($intruder)->postJson("/api/v1/attempts/$id/media/{$this->audio->public_id}/grant", ['client_id' => self::CLIENT_A])->assertNotFound();

        $this->assertSame(['text' => 'mine'], AttemptAnswer::firstOrFail()->answer);
        $this->assertSame('IN_PROGRESS', $this->attemptModel($id)->status->value);
        $this->assertSame(self::CLIENT_A, $this->attemptModel($id)->active_client_id);
        $this->assertSame([], $this->actingAs($intruder)->getJson('/api/v1/attempts')->json('data'));
        $this->assertNull($this->actingAs($intruder)->getJson('/api/v1/exams/'.$this->set->slug)->json('data.active_attempt_id'));
    }

    public function test_an_unknown_attempt_id_and_malformed_ids_are_404(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();

        $this->actingAs($user)->getJson('/api/v1/attempts/01ARZ3NDEKTSV4RRFFQ69G5FAV')->assertNotFound();
        $this->actingAs($user)->getJson('/api/v1/attempts/123')->assertNotFound();
        $this->actingAs($user)->getJson('/api/v1/attempts/01ARZ3NDEKTSV4RRFFQ69G5FAV/result')->assertNotFound();
    }

    public function test_guests_get_401_on_every_student_route(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $id = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
        $slug = $this->set->slug;

        foreach ([
            ['getJson', '/api/v1/exams'], ['getJson', "/api/v1/exams/$slug"], ['postJson', "/api/v1/exams/$slug/attempts"],
            ['getJson', '/api/v1/attempts'], ['getJson', "/api/v1/attempts/$id"], ['postJson', "/api/v1/attempts/$id/resume"],
            ['putJson', "/api/v1/attempts/$id/answers"], ['postJson', "/api/v1/attempts/$id/submit"], ['getJson', "/api/v1/attempts/$id/result"],
            ['postJson', "/api/v1/attempts/$id/media/$id/grant"], ['getJson', "/api/v1/admin/exam-sets/$id/attempts"],
        ] as [$method, $url]) {
            $this->assertEnvelope($this->{$method}($url), 401, 'unauthenticated');
        }
    }

    public function test_the_stream_route_requires_a_valid_signature_not_a_session(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $id = $this->begin($user);

        $this->actingAs($user)->getJson("/api/v1/attempts/$id/media/{$this->audio->public_id}/stream")->assertForbidden();
    }

    public function test_users_who_have_not_completed_onboarding_are_blocked(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $fresh = User::factory()->notOnboarded()->create();

        $this->assertEnvelope($this->actingAs($fresh)->getJson('/api/v1/exams'), 403, 'onboarding_required');
        $this->assertEnvelope($this->startAttempt($fresh), 403, 'onboarding_required');
    }

    public function test_suspended_accounts_are_blocked(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->actingAs(User::factory()->suspended()->create())->getJson('/api/v1/exams')->assertForbidden();
    }

    public function test_admin_attempt_list_is_admin_only_and_read_only(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $student = $this->student();
        $id = $this->begin($student);
        $url = "/api/v1/admin/exam-sets/{$this->set->public_id}/attempts";

        $this->assertEnvelope($this->actingAs($student)->getJson($url), 403, 'forbidden');
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->postJson($url)->assertStatus(405);
        $this->actingAs($admin)->deleteJson($url)->assertStatus(405);

        $res = $this->actingAs($admin)->getJson($url)->assertOk();
        $res->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.status', 'IN_PROGRESS')->assertJsonPath('data.0.user.id', $student->id)
            ->assertJsonPath('data.0.user.email', $student->email)->assertJsonPath('data.0.version', 1)->assertJsonPath('meta.total', 1);
        $this->assertEqualsCanonicalizing(
            ['id', 'mode', 'status', 'result_status', 'version', 'user', 'started_at', 'deadline_at', 'submitted_at', 'expired_at', 'raw_score', 'raw_max'],
            array_keys($res->json('data.0')),
        );
        $this->actingAs($admin)->getJson($url.'?status=SUBMITTED')->assertOk()->assertJsonPath('meta.total', 0);
        $this->actingAs($admin)->getJson($url.'?mode=PART_TEST&version=1&q='.substr($student->email, 0, 5))->assertOk()->assertJsonPath('meta.total', 1);
        $this->actingAs($admin)->getJson('/api/v1/admin/exam-sets/01ARZ3NDEKTSV4RRFFQ69G5FAV/attempts')->assertNotFound();
    }

    public function test_exam_sets_report_when_they_are_in_use(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $other = $this->makeExam(ExamMode::PART_TEST, slug: 'unused-set');
        $admin = User::factory()->admin()->create();
        $student = $this->student();
        $this->startAttempt($student, 'listening-test-1')->assertCreated();

        $list = $this->actingAs($admin)->getJson('/api/v1/admin/exam-sets')->assertOk()->json('data');
        $byId = collect($list)->keyBy('id');
        $this->assertSame(1, $byId[ExamSet::where('slug', 'listening-test-1')->first()->public_id]['attempts_count']);
        $this->assertTrue($byId[ExamSet::where('slug', 'listening-test-1')->first()->public_id]['in_use']);
        $this->assertFalse($byId[$other->public_id]['in_use']);
        $this->actingAs($admin)->getJson('/api/v1/admin/exam-sets/'.$other->public_id)->assertOk()->assertJsonPath('data.in_use', false)->assertJsonPath('data.attempts_count', 0);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Catalog
    // ---------------------------------------------------------------------------------------------------------

    public function test_catalog_lists_only_published_served_sets_and_full_mocks_with_quota_access(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'visible-part');
        $this->makeExam(ExamMode::PRACTICE, slug: 'visible-practice');
        $this->makeExam(ExamMode::PART_TEST, slug: 'archived-one');
        ExamSet::where('slug', 'archived-one')->update(['status' => 'ARCHIVED']);
        $this->makeExam(ExamMode::PART_TEST, slug: 'draft-one');
        ExamSet::where('slug', 'draft-one')->update(['status' => 'DRAFT']);
        $this->makeExam(ExamMode::PART_TEST, slug: 'writing-one');
        ExamSet::where('slug', 'writing-one')->update(['skill' => 'WRITING']);
        $this->makeExam(ExamMode::FULL_MOCK, slug: 'full-mock');
        ExamSet::where('slug', 'full-mock')->update(['skill' => null]);

        // FREE plan learner who already used this month's single Full Mock (ADR-018).
        $free = User::factory()->create();
        ExamAttempt::factory()->create(['user_id' => $free->id, 'exam_version_id' => $this->version->id, 'mode' => 'FULL_MOCK', 'status' => 'SUBMITTED', 'counted_at' => now()]);

        $res = $this->actingAs($free)->getJson('/api/v1/exams?per_page=30')->assertOk();
        $slugs = array_column($res->json('data'), 'slug');
        sort($slugs);
        $this->assertSame(['full-mock', 'visible-part', 'visible-practice'], $slugs);

        $byKind = collect($res->json('data'))->keyBy('kind');
        $this->assertSame(['allowed' => true, 'reason' => null], $byKind['PRACTICE']['access']);
        $this->assertSame(['allowed' => true, 'reason' => null], $byKind['PART_TEST']['access']);
        $this->assertSame(['allowed' => false, 'reason' => 'quota_exceeded'], $byKind['FULL_MOCK']['access']);
        $this->assertNull($byKind['FULL_MOCK']['skill']);
        $this->assertSame(11, $byKind['PART_TEST']['question_count']);
        foreach (['id', 'slug', 'title', 'kind', 'skill', 'module', 'version', 'question_count', 'access', 'active_attempt_id'] as $key) {
            $this->assertArrayHasKey($key, $byKind['PART_TEST']);
        }

        $this->actingAs($free)->getJson('/api/v1/exams?kind=PRACTICE')->assertOk()->assertJsonCount(1, 'data');
        $this->actingAs($free)->getJson('/api/v1/exams?q=Listening')->assertOk()->assertJsonCount(3, 'data');
        $this->actingAs($free)->getJson('/api/v1/exams?kind=FULL_MOCK')->assertOk()->assertJsonCount(1, 'data');
        $this->actingAs($free)->getJson('/api/v1/exams?skill=WRITING')->assertStatus(422);
    }

    public function test_catalog_hides_a_set_whose_current_version_is_not_published(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = $this->student();
        $this->version->update(['status' => 'ARCHIVED']);

        $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($user)->getJson('/api/v1/exams/'.$this->set->slug)->assertNotFound();
        $this->startAttempt($user)->assertNotFound();
    }

    public function test_exam_detail_describes_the_exam_without_any_content(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 1500]]]);
        $user = $this->student();

        $res = $this->actingAs($user)->getJson('/api/v1/exams/'.$this->set->slug)->assertOk();
        $res->assertJsonPath('data.time_limit_seconds', 1500)->assertJsonPath('data.access.allowed', true)->assertJsonPath('data.question_count', 11)
            ->assertJsonPath('data.config.audio.replay', false)->assertJsonPath('data.config.timer.seconds', 1500)
            ->assertJsonPath('data.sections.0.parts.0.label', 'Part 1')->assertJsonPath('data.sections.0.parts.0.question_count', 11)
            ->assertJsonPath('data.sections.0.parts.0.instruction', 'Listen and answer.')->assertJsonPath('data.active_attempt_id', null);
        $this->assertArrayNotHasKey('entitlement', $res->json('data.config'));
        $this->assertNoLeak($res, 'detail');
        $this->assertStringNotContainsString('Opens at', $res->getContent());
        $this->assertStringNotContainsString($this->audio->public_id, $res->getContent());
        $this->actingAs($user)->getJson('/api/v1/exams/does-not-exist')->assertNotFound();

        $id = $this->begin($user);
        $this->actingAs($user)->getJson('/api/v1/exams/'.$this->set->slug)->assertJsonPath('data.active_attempt_id', $id);
    }

    public function test_attempt_counts_do_not_leak_across_users_in_the_catalog(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $a = $this->student();
        $b = $this->student();
        $this->begin($a);

        $this->assertNotNull($this->actingAs($a)->getJson('/api/v1/exams')->json('data.0.active_attempt_id'));
        $this->assertNull($this->actingAs($b)->getJson('/api/v1/exams')->json('data.0.active_attempt_id'));
        $this->assertSame(1, ExamAttempt::count());
    }
}
