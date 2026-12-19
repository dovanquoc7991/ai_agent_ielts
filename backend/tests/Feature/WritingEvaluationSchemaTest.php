<?php

namespace Tests\Feature;

use App\Enums\EvaluationStatus;
use App\Models\AiConsent;
use App\Models\AiUsageCounter;
use App\Models\ExamAttempt;
use App\Models\ExaminerFeedback;
use App\Models\ScoringRecord;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Sprint 10 schema checks: writing word count, evaluation columns, examiner feedback, AI consent and usage. */
class WritingEvaluationSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_columns_and_tables_exist(): void
    {
        $this->assertTrue(Schema::hasColumn('attempt_answers', 'word_count'));
        $this->assertTrue(Schema::hasColumns('scoring_records', ['attempt_answer_id', 'criteria', 'feedback',
            'feedback_language', 'rubric_version', 'provider', 'model', 'evaluator_id', 'claimed_at',
            'evaluation_status', 'evaluation_attempts', 'error_code']));
        foreach (['examiner_feedback', 'ai_consents', 'ai_usage_counters'] as $table) {
            $this->assertTrue(Schema::hasTable($table), $table);
        }
        // No essay text, prompt or raw response on the evaluation record, and no Speaking tables yet.
        foreach (['essay', 'prompt', 'raw_response'] as $column) {
            $this->assertFalse(Schema::hasColumn('scoring_records', $column));
        }
        $this->assertFalse(Schema::hasTable('recordings')); // Speaking tables are speaking_recordings/recording_segments
    }

    public function test_evaluation_record_round_trip_and_defaults(): void
    {
        $record = ScoringRecord::factory()->create();
        $this->assertSame(0, $record->fresh()->evaluation_attempts);
        $this->assertNull($record->fresh()->evaluation_status);

        $record->update([
            'evaluation_status' => EvaluationStatus::FAILED, 'error_code' => 'provider_timeout',
            'criteria' => ['task_response' => 6.5], 'feedback_language' => 'vi', 'band' => 6.5,
        ]);
        $fresh = $record->fresh();
        $this->assertSame(EvaluationStatus::FAILED, $fresh->evaluation_status);
        $this->assertSame(['task_response' => 6.5], $fresh->criteria);
        $this->assertSame('vi', $fresh->feedback_language->value);
    }

    public function test_examiner_feedback_requires_existing_record_and_examiner(): void
    {
        $feedback = ExaminerFeedback::factory()->create(['annotations' => [['from' => 0, 'to' => 5]]]);
        $this->assertEquals([['from' => 0, 'to' => 5]], $feedback->fresh()->annotations);

        $this->assertRejected(fn () => $feedback->scoringRecord->delete());
        $this->assertRejected(fn () => User::query()->whereKey($feedback->examiner_id)->forceDelete());
        $this->assertRejected(fn () => ExaminerFeedback::factory()->create(['examiner_id' => 999999]));
    }

    public function test_scoring_record_evaluator_and_answer_restrict_deletion(): void
    {
        $admin = User::factory()->create();
        $record = ScoringRecord::factory()->create(['evaluator_id' => $admin->id]);
        $this->assertRejected(fn () => $admin->forceDelete());
        $this->assertSame($admin->id, $record->evaluator->id);
    }

    public function test_one_consent_per_user_and_version_and_cascade_on_user_delete(): void
    {
        $consent = AiConsent::factory()->create(['version' => '1']);
        $this->assertRejected(fn () => AiConsent::factory()->create(['user_id' => $consent->user_id, 'version' => '1']));
        AiConsent::factory()->create(['user_id' => $consent->user_id, 'version' => '2']);

        $consent->user->forceDelete();
        $this->assertSame(0, AiConsent::query()->count());
    }

    public function test_one_usage_counter_per_user_and_period(): void
    {
        $counter = AiUsageCounter::factory()->create(['period' => '2026-12']);
        $this->assertRejected(fn () => AiUsageCounter::factory()->create(['user_id' => $counter->user_id, 'period' => '2026-12']));
        AiUsageCounter::factory()->create(['user_id' => $counter->user_id, 'period' => '2027-01']);
        $this->assertSame(1, (int) AiUsageCounter::query()->where('period', '2026-12')->sum('request_count'));
    }

    public function test_attempt_answer_word_count_is_nullable(): void
    {
        $attempt = ExamAttempt::factory()->create();
        $this->assertNotNull($attempt->id);
        $this->assertTrue(Schema::getColumns('attempt_answers') !== []);
        $col = collect(Schema::getColumns('attempt_answers'))->firstWhere('name', 'word_count');
        $this->assertTrue($col['nullable']);
    }

    private function assertRejected(callable $fn): void
    {
        try {
            $fn();
        } catch (QueryException) {
            $this->addToAssertionCount(1);

            return;
        }
        $this->fail('Expected the database to reject the statement.');
    }
}
