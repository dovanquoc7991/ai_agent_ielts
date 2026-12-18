<?php

namespace Tests\Feature\Exams;

use App\Enums\EvaluationStatus;
use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\ResultStatus;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Jobs\EvaluateWritingJob;
use App\Models\AuditLog;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\Question;
use App\Models\QuestionGroup;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\Writing\AiEvaluationProvider;
use App\Services\Writing\AiProviderException;
use App\Services\Writing\FakeAiProvider;
use App\Services\Writing\GeminiProvider;
use App\Services\Writing\WritingEvaluationService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Monolog\Handler\TestHandler;

/** Sprint 10: Writing autosave, AI evaluation (fake provider), consent, gates, limits, examiner scoring. */
class WritingEvaluationTest extends AttemptTestCase
{
    private const ESSAY = 'ZEBRA-MARKER the quick brown fox jumps over the lazy dog';

    private FakeAiProvider $ai;

    /** @var array<int, Question> 1 = Task 1, 2 = Task 2 */
    private array $tasks = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['exam.served_skills' => ['LISTENING', 'READING', 'WRITING']]);
        $this->ai = new FakeAiProvider;
        $this->app->instance(AiEvaluationProvider::class, $this->ai);
    }

    private function makeWriting(ExamMode $kind = ExamMode::SKILL_TEST): ExamSet
    {
        $set = ExamSet::factory()->create([
            'slug' => 'writing-test-1', 'title' => 'Writing test', 'kind' => $kind, 'skill' => Skill::WRITING, 'module' => Module::ACADEMIC,
            'status' => PublicationStatus::PUBLISHED,
        ]);
        $version = ExamVersion::factory()->create([
            'exam_set_id' => $set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(),
            'allowed_modes' => [$kind->value], 'content_hash' => hash('sha256', 'w'),
        ]);
        $section = ExamSection::factory()->create(['exam_version_id' => $version->id, 'skill' => Skill::WRITING, 'position' => 1, 'title' => 'Writing']);
        $part = ExamPart::factory()->create(['exam_section_id' => $section->id, 'position' => 1, 'label' => 'Writing', 'passage_id' => null]);
        foreach ([1 => QuestionType::WRITING_TASK_1_GENERAL, 2 => QuestionType::WRITING_TASK_2] as $i => $type) {
            $group = QuestionGroup::factory()->create([
                'skill' => Skill::WRITING, 'question_type' => $type, 'payload' => ['schema_version' => 1, 'min_words' => $i === 1 ? 150 : 250], 'frozen_at' => now(),
            ]);
            $this->tasks[$i] = Question::factory()->create(['question_group_id' => $group->id, 'position' => 1, 'payload' => ['schema_version' => 1, 'prompt' => "Prompt $i"]]);
            ExamItem::factory()->create(['exam_part_id' => $part->id, 'position' => $i, 'question_group_id' => $group->id, 'number_start' => null, 'number_end' => null]);
        }
        $set->update(['current_version_id' => $version->id]);
        $this->set = $set->fresh();

        return $this->set;
    }

    private function write(User $user, string $attempt, int $task, string $text, int $seq = 1)
    {
        return $this->putAnswers($user, $attempt, [['question_id' => $this->tasks[$task]->public_id, 'client_seq' => $seq, 'value' => $text]]);
    }

    /** Submitted Writing attempt with both tasks answered. */
    private function submitted(User $user, ExamMode $kind = ExamMode::SKILL_TEST): string
    {
        $this->makeWriting($kind);
        $id = $this->begin($user);
        $this->write($user, $id, 1, self::ESSAY)->assertOk();
        $this->write($user, $id, 2, 'Second essay text here')->assertOk();
        $this->submitAttempt($user, $id)->assertOk();

        return $id;
    }

    private function consent(User $user): void
    {
        $this->actingAs($user)->postJson('/api/v1/ai-consent', ['version' => 'v1'])->assertOk();
    }

    private function evaluate(User $user, string $attempt, int $task = 1, array $body = [])
    {
        return $this->actingAs($user)->postJson("/api/v1/attempts/$attempt/writing/{$this->tasks[$task]->public_id}/evaluation", $body);
    }

    public function test_autosave_stores_text_and_server_word_count(): void
    {
        $user = $this->student();
        $this->makeWriting();
        $id = $this->begin($user);

        $this->write($user, $id, 1, "  one two\nthree   four  ")->assertOk();
        $row = $this->attemptModel($id)->answers()->first();
        $this->assertSame(4, $row->word_count);
        $this->assertSame("one two\nthree   four", $row->text());

        $this->write($user, $id, 1, '', 2)->assertOk(); // clearing
        $this->assertNull($row->fresh()->word_count);
    }

    public function test_writing_size_limit_and_other_answers_keep_500_limit(): void
    {
        config(['exam.writing.max_chars' => 100]);
        $user = $this->student();
        $this->makeWriting();
        $id = $this->begin($user);

        $this->write($user, $id, 1, str_repeat('a ', 50))->assertOk(); // exactly 100 chars
        $this->write($user, $id, 1, str_repeat('a ', 60), 2)->assertStatus(422);
    }

    public function test_listening_answer_over_500_chars_is_still_rejected(): void
    {
        $user = $this->student();
        $this->makeExam();
        $id = $this->begin($user);
        $this->putAnswers($user, $id, [$this->answer(1, str_repeat('x', 501))])->assertStatus(422);
    }

    public function test_submit_creates_queue_placeholders_and_no_skill_score(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);

        $attempt = $this->attemptModel($id);
        $this->assertSame(ResultStatus::PARTIAL, $attempt->result_status);
        $placeholders = ScoringRecord::query()->where('exam_attempt_id', $attempt->id)->get();
        $this->assertCount(2, $placeholders);
        $this->assertTrue($placeholders->every(fn ($r) => $r->source === ScoringSource::EXAMINER && $r->status === ScoringStatus::PENDING && $r->band === null));

        $res = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk();
        $this->assertNull($res->json('data.score'));
        $this->assertSame('NOT_REQUESTED', $res->json('data.writing.0.status'));
        $this->assertSame(150, $res->json('data.writing.0.min_words'));
    }

    public function test_no_evaluation_and_nothing_sent_without_consent(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);

        $this->evaluate($user, $id)->assertStatus(409)->assertJsonPath('reason', 'ai_consent_required');
        $this->assertSame([], $this->ai->received);
        $this->assertSame(0, ScoringRecord::query()->where('source', ScoringSource::AI->value)->count());
    }

    public function test_consent_endpoints(): void
    {
        $user = $this->student();
        $res = $this->actingAs($user)->getJson('/api/v1/ai-consent')->assertOk();
        $this->assertFalse($res->json('data.consented'));
        $this->assertNotEmpty($res->json('data.disclosure.en'));
        $this->assertNotEmpty($res->json('data.disclosure.vi'));

        $this->actingAs($user)->postJson('/api/v1/ai-consent', ['version' => 'old'])->assertStatus(422);
        $this->consent($user);
        $this->consent($user); // idempotent
        $this->assertTrue($this->actingAs($user)->getJson('/api/v1/ai-consent')->json('data.consented'));
        $this->assertDatabaseCount('ai_consents', 1);
    }

    public function test_ai_evaluation_success_is_an_estimate_and_payload_is_text_only(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);

        $res = $this->evaluate($user, $id, 1, ['feedback_language' => 'vi'])->assertStatus(202);
        $this->assertSame('ESTIMATED', $res->json('data.status'));
        $this->assertSame('ESTIMATE', $res->json('data.estimate.label'));
        $this->assertSame(6.5, $res->json('data.estimate.band')); // mean 6.25 -> 6.5
        $this->assertSame('vi', $res->json('data.estimate.feedback_language'));
        $this->assertNull($res->json('data.verified'));

        $record = ScoringRecord::query()->where('source', ScoringSource::AI->value)->firstOrFail();
        $this->assertSame(ScoringStatus::ESTIMATED, $record->status);
        $this->assertSame(EvaluationStatus::COMPLETED, $record->evaluation_status);
        $this->assertSame('fake', $record->provider);

        // Text-only payload: exactly these keys, no name, email or ids.
        $this->assertCount(1, $this->ai->received);
        $sent = $this->ai->received[0];
        $this->assertEqualsCanonicalizing(['task_type', 'task_prompt', 'essay', 'language', 'min_words'], array_keys($sent));
        $this->assertSame(self::ESSAY, $sent['essay']);
        $flat = json_encode($sent);
        foreach ([$user->name, $user->email, $this->attemptModel($id)->public_id, $this->tasks[1]->public_id] as $private) {
            $this->assertStringNotContainsString((string) $private, $flat);
        }

        // Second request for the same task is refused.
        $this->evaluate($user, $id)->assertStatus(409)->assertJsonPath('reason', 'evaluation_exists');
    }

    public function test_invalid_provider_output_is_clamped_or_fails(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);
        $this->ai->response = ['criteria' => ['task_response' => 12, 'coherence_cohesion' => 6.3, 'lexical_resource' => 7, 'grammatical_range' => 7], 'feedback' => '<b>Good</b> work'];

        $res = $this->evaluate($user, $id)->assertStatus(202);
        $this->assertEquals(9.0, $res->json('data.estimate.criteria.task_response'));
        $this->assertSame(6.5, $res->json('data.estimate.criteria.coherence_cohesion'));
        $this->assertSame('Good work', $res->json('data.estimate.feedback'));

        $this->ai->response = ['criteria' => ['task_response' => 'high'], 'feedback' => 'x'];
        $res = $this->evaluate($user, $id, 2);
        // Sync queue: the retryable invalid output surfaces as an exception only through the job; the record is not an estimate.
        $this->assertNotSame('ESTIMATED', ScoringRecord::query()->where('source', ScoringSource::AI->value)->latest('id')->first()->status->value);
    }

    public function test_part_test_gate(): void
    {
        $user = $this->student();
        $id = $this->submitted($user, ExamMode::PART_TEST);
        $this->consent($user);

        $this->evaluate($user, $id)->assertStatus(409)->assertJsonPath('reason', 'ai_not_allowed_in_part_test');
        $this->assertSame([], $this->ai->received);
        $tasks = $this->actingAs($user)->getJson("/api/v1/attempts/$id/writing")->assertOk();
        $this->assertFalse($tasks->json('data.tasks.0.can_request'));

        config(['exam.writing.ai_in_part_test' => true]);
        $this->evaluate($user, $id)->assertStatus(202);
    }

    public function test_evaluation_needs_an_ended_attempt(): void
    {
        $user = $this->student();
        $this->makeWriting();
        $id = $this->begin($user);
        $this->write($user, $id, 1, self::ESSAY);
        $this->consent($user);

        $this->evaluate($user, $id)->assertStatus(409)->assertJsonPath('reason', 'attempt_not_finished');
    }

    public function test_only_the_owner_can_see_or_request(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);
        $other = $this->student();
        $this->consent($other);

        $this->actingAs($other)->getJson("/api/v1/attempts/$id/writing")->assertNotFound();
        $this->actingAs($other)->getJson("/api/v1/attempts/$id/writing/{$this->tasks[1]->public_id}")->assertNotFound();
        $this->evaluate($other, $id)->assertNotFound();
        $this->actingAs($other)->postJson("/api/v1/attempts/$id/writing/{$this->tasks[1]->public_id}/evaluation/retry")->assertNotFound();
        $this->actingAs($other)->getJson("/api/v1/attempts/$id/result")->assertNotFound();
        $this->assertSame([], $this->ai->received);
    }

    public function test_per_user_monthly_limit_and_global_cap(): void
    {
        config(['exam.writing.ai.monthly_user_limit' => 1]);
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);

        $this->evaluate($user, $id, 1)->assertStatus(202);
        $this->evaluate($user, $id, 2)->assertStatus(429)->assertJsonPath('reason', 'ai_user_limit_reached');
        $this->assertDatabaseHas('ai_usage_counters', ['user_id' => $user->id, 'request_count' => 1]);
        $this->assertCount(1, $this->ai->received);

        config(['exam.writing.ai.monthly_user_limit' => 10, 'exam.writing.ai.monthly_global_cap' => 1]);
        $this->evaluate($user, $id, 2)->assertStatus(503)->assertJsonPath('reason', 'ai_capacity_reached');
        $this->assertCount(1, $this->ai->received);
    }

    public function test_short_window_rate_limit(): void
    {
        config(['exam.writing.ai.rate_per_minute' => 1]);
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);

        $this->evaluate($user, $id, 1)->assertStatus(202);
        $this->evaluate($user, $id, 2)->assertStatus(429);
    }

    public function test_timeout_retries_then_failed_state_keeps_the_submission_and_can_be_retried(): void
    {
        Queue::fake();
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);
        $this->evaluate($user, $id)->assertStatus(202);
        Queue::assertPushed(EvaluateWritingJob::class);
        $record = ScoringRecord::query()->where('source', ScoringSource::AI->value)->firstOrFail();
        $job = new EvaluateWritingJob($record->id);
        $this->assertSame(3, $job->tries);

        $this->ai->failWith = new AiProviderException('provider_timeout', true);
        try {
            $job->handle(app(WritingEvaluationService::class));
            $this->fail('A retryable error must be rethrown so the queue retries.');
        } catch (AiProviderException) {
        }
        $record->refresh();
        $this->assertSame(EvaluationStatus::PENDING, $record->evaluation_status);
        $this->assertSame('provider_timeout', $record->error_code);
        $this->assertSame(1, $record->evaluation_attempts);

        $job->failed(new AiProviderException('provider_timeout', true)); // last try exhausted
        $this->assertSame(EvaluationStatus::FAILED, $record->fresh()->evaluation_status);

        $res = $this->actingAs($user)->getJson("/api/v1/attempts/$id/writing/{$this->tasks[1]->public_id}")->assertOk();
        $this->assertSame('FAILED', $res->json('data.status'));
        $this->assertTrue($res->json('data.can_retry'));
        $this->assertNotEmpty($res->json('data.estimate.message'));
        $this->assertSame(self::ESSAY, $this->attemptModel($id)->answers()->orderBy('id')->first()->text()); // submission kept

        // Retry: allowed once the provider recovers.
        $this->ai->failWith = null;
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/writing/{$this->tasks[1]->public_id}/evaluation/retry")->assertStatus(202);
        $this->assertSame(EvaluationStatus::PENDING, $record->fresh()->evaluation_status);
        $job->handle(app(WritingEvaluationService::class));
        $this->assertSame(ScoringStatus::ESTIMATED, $record->fresh()->status);
        $this->assertDatabaseHas('ai_usage_counters', ['user_id' => $user->id, 'request_count' => 2]);

        $this->actingAs($user)->postJson("/api/v1/attempts/$id/writing/{$this->tasks[1]->public_id}/evaluation/retry")->assertStatus(409);
    }

    public function test_permanent_provider_error_fails_without_retry(): void
    {
        Queue::fake();
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);
        $this->evaluate($user, $id)->assertStatus(202);
        $record = ScoringRecord::query()->where('source', ScoringSource::AI->value)->firstOrFail();

        $this->ai->failWith = new AiProviderException('provider_rejected', false);
        (new EvaluateWritingJob($record->id))->handle(app(WritingEvaluationService::class));
        $this->assertSame(EvaluationStatus::FAILED, $record->fresh()->evaluation_status);
        $this->assertSame('provider_rejected', $record->fresh()->error_code);
    }

    public function test_no_essay_text_in_logs(): void
    {
        Queue::fake();
        $handler = new TestHandler;
        Log::getLogger()->pushHandler($handler);
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);
        $this->evaluate($user, $id)->assertStatus(202);
        $record = ScoringRecord::query()->where('source', ScoringSource::AI->value)->firstOrFail();

        $this->ai->failWith = new AiProviderException('provider_rejected', false);
        (new EvaluateWritingJob($record->id))->handle(app(WritingEvaluationService::class));

        $this->assertTrue($handler->hasWarningRecords(), 'the failure is logged');
        foreach ($handler->getRecords() as $log) {
            $this->assertStringNotContainsString('ZEBRA-MARKER', json_encode($log->toArray()));
        }
    }

    public function test_gemini_provider_maps_http_failures_and_sends_text_only(): void
    {
        config(['services.gemini.key' => 'test-key', 'services.gemini.model' => 'm1']);
        $this->app->forgetInstance(AiEvaluationProvider::class);
        $this->app->bind(AiEvaluationProvider::class, fn () => new GeminiProvider);
        $input = ['task_type' => 'Writing Task 2', 'task_prompt' => 'P', 'essay' => 'My </essay> essay', 'language' => 'en', 'min_words' => 250];

        $mode = 'ok';
        Http::fake(['*' => function () use (&$mode) {
            if ($mode === 'timeout') {
                throw new ConnectionException('timed out');
            }
            if ($mode === 'ssl') {
                throw new ConnectionException('cURL error 60: SSL certificate problem: unable to get local issuer certificate');
            }

            return $mode === 'ok'
                ? Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode(['criteria' => ['task_response' => 6], 'feedback' => 'ok'])]]]]]])
                : Http::response('x', (int) $mode);
        }]);
        $out = app(AiEvaluationProvider::class)->evaluate($input);
        $this->assertSame('ok', $out['feedback']);
        Http::assertSent(function ($request) {
            return $request->hasHeader('x-goog-api-key', 'test-key') && ! str_contains($request->url(), 'test-key')
                && substr_count($request['contents'][0]['parts'][0]['text'], '</essay>') === 1; // only the wrapper's own closing tag
        });

        foreach ([[429, 'provider_rate_limited', true], [503, 'provider_unavailable', true], [400, 'provider_rejected', false]] as [$status, $code, $retry]) {
            $mode = (string) $status;
            try {
                app(AiEvaluationProvider::class)->evaluate($input);
                $this->fail('expected failure');
            } catch (AiProviderException $e) {
                $this->assertSame([$code, $retry], [$e->errorCode, $e->retryable]);
            }
        }
        $mode = 'timeout';
        try {
            app(AiEvaluationProvider::class)->evaluate($input);
            $this->fail('expected timeout');
        } catch (AiProviderException $e) {
            $this->assertSame('provider_timeout', $e->errorCode);
        }

        // TLS/certificate and connection failures are not timeouts.
        $mode = 'ssl';
        try {
            app(AiEvaluationProvider::class)->evaluate($input);
            $this->fail('expected connection failure');
        } catch (AiProviderException $e) {
            $this->assertSame('provider_connection_failed', $e->errorCode);
        }
    }

    public function test_admin_queue_open_score_verify_and_student_sees_verified(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);
        $this->consent($user);
        $this->evaluate($user, $id)->assertStatus(202);
        $admin = User::factory()->admin()->create();

        $pending = $this->actingAs($admin)->getJson('/api/v1/admin/writing/queue')->assertOk();
        $this->assertCount(2, $pending->json('data'));
        $this->assertSame('pending', $pending->json('meta.filter'));
        $this->assertCount(1, $this->actingAs($admin)->getJson('/api/v1/admin/writing/queue?filter=ai_done')->json('data'));
        $this->actingAs($admin)->getJson('/api/v1/admin/writing/queue?filter=bogus')->assertStatus(422);

        $submission = $pending->json('data.0.id');
        $open = $this->actingAs($admin)->getJson("/api/v1/admin/writing/submissions/$submission")->assertOk();
        $this->assertSame(self::ESSAY, $open->json('data.essay'));
        $this->assertSame('writing.opened', AuditLog::query()->latest('id')->first()->action);

        $this->actingAs($admin)->postJson("/api/v1/admin/writing/submissions/$submission/score", ['criteria' => ['task_response' => 6.2]])->assertStatus(422);
        $score = ['criteria' => ['task_response' => 7, 'coherence_cohesion' => 7, 'lexical_resource' => 6.5, 'grammatical_range' => 6.5], 'comment' => 'Well done'];
        $res = $this->actingAs($admin)->postJson("/api/v1/admin/writing/submissions/$submission/score", $score)->assertCreated();
        $this->assertSame('VERIFIED', $res->json('data.status'));
        $this->assertEquals(7.0, $res->json('data.band')); // mean 6.75 -> 7
        $this->assertSame('writing.verified', AuditLog::query()->latest('id')->first()->action);
        $this->assertDatabaseHas('examiner_feedback', ['examiner_id' => $admin->id, 'comment' => 'Well done']);

        // Placeholder and AI estimate are kept as SUPERSEDED history.
        $task = $this->attemptModel($id)->answers()->orderBy('id')->first();
        $statuses = ScoringRecord::query()->where('attempt_answer_id', $task->id)->pluck('status')->map->value->all();
        $this->assertEqualsCanonicalizing(['SUPERSEDED', 'SUPERSEDED', 'VERIFIED'], $statuses);
        $this->assertSame(ResultStatus::PARTIAL, $this->attemptModel($id)->result_status); // task 2 still waits

        $view = $this->actingAs($user)->getJson("/api/v1/attempts/$id/writing/{$this->tasks[1]->public_id}")->assertOk();
        $this->assertSame('VERIFIED', $view->json('data.status'));
        $this->assertNull($view->json('data.estimate'));
        $this->assertSame('VERIFIED', $view->json('data.verified.label'));
        $this->assertSame('Well done', $view->json('data.verified.comment'));
        $this->evaluate($user, $id)->assertStatus(409)->assertJsonPath('reason', 'evaluation_verified');

        $result = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk();
        $this->assertEquals(7.0, $result->json('data.writing.0.verified.band'));
    }

    public function test_admin_endpoints_reject_guests(): void
    {
        $this->getJson('/api/v1/admin/writing/queue')->assertUnauthorized();
        $this->getJson('/api/v1/admin/writing/submissions/'.str_repeat('A', 26))->assertUnauthorized();
    }

    public function test_admin_endpoints_reject_students(): void
    {
        $user = $this->student();
        $id = $this->submitted($user);
        $record = ScoringRecord::query()->where('exam_attempt_id', $this->attemptModel($id)->id)->firstOrFail();

        $this->actingAs($user)->getJson('/api/v1/admin/writing/queue')->assertForbidden();
        $this->actingAs($user)->getJson("/api/v1/admin/writing/submissions/{$record->public_id}")->assertForbidden();
        $this->actingAs($user)->postJson("/api/v1/admin/writing/submissions/{$record->public_id}/score", [])->assertForbidden();
    }
}
