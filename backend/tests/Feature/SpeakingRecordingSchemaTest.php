<?php

namespace Tests\Feature;

use App\Enums\RecordingDeleteReason;
use App\Enums\RecordingSegmentStatus;
use App\Enums\RecordingStatus;
use App\Models\ExamAttempt;
use App\Models\Question;
use App\Models\RecordingSegment;
use App\Models\SpeakingRecording;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Sprint 11 schema and model checks: speaking_recordings and recording_segments. */
class SpeakingRecordingSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_tables_and_columns_exist_without_audio_content(): void
    {
        $this->assertTrue(Schema::hasColumns('speaking_recordings', ['public_id', 'exam_attempt_id', 'question_id',
            'client_recording_id', 'take_no', 'status', 'mime_type', 'duration_ms', 'size_bytes', 'sha256',
            'segment_count', 'disk', 'path', 'failure_code', 'last_segment_at', 'finalized_at', 'locked_at',
            'retain_until', 'deleted_at', 'deleted_reason']));
        $this->assertTrue(Schema::hasColumns('recording_segments', ['speaking_recording_id', 'seq', 'size_bytes',
            'sha256', 'status', 'path', 'received_at']));
        foreach (['audio', 'content', 'blob', 'transcript'] as $column) {
            $this->assertFalse(Schema::hasColumn('speaking_recordings', $column));
            $this->assertFalse(Schema::hasColumn('recording_segments', $column));
        }
    }

    public function test_defaults_and_public_id(): void
    {
        $recording = SpeakingRecording::factory()->create();
        $fresh = $recording->fresh();
        $this->assertSame(26, strlen($fresh->public_id));
        $this->assertSame(RecordingStatus::RECORDING, $fresh->status);
        $this->assertSame(1, $fresh->take_no);
        $this->assertNull($fresh->deleted_at);
        $this->assertSame(RecordingSegmentStatus::RECEIVED, RecordingSegment::factory()->create()->fresh()->status);
    }

    public function test_unique_keys(): void
    {
        $recording = SpeakingRecording::factory()->create();
        $same = ['exam_attempt_id' => $recording->exam_attempt_id, 'question_id' => $recording->question_id];

        // Idempotent create take: same client id in the same attempt and question.
        $this->assertRejected(fn () => SpeakingRecording::factory()->create($same + [
            'client_recording_id' => $recording->client_recording_id, 'take_no' => 2]));
        // Take numbering.
        $this->assertRejected(fn () => SpeakingRecording::factory()->create($same + ['take_no' => 1]));
        // A second take and the same client id on another question are fine.
        SpeakingRecording::factory()->create($same + ['take_no' => 2]);
        SpeakingRecording::factory()->create([
            'exam_attempt_id' => $recording->exam_attempt_id, 'client_recording_id' => $recording->client_recording_id]);

        $this->assertRejected(fn () => SpeakingRecording::factory()->create(['public_id' => $recording->public_id]));

        RecordingSegment::factory()->create(['speaking_recording_id' => $recording->id, 'seq' => 0]);
        $this->assertRejected(fn () => RecordingSegment::factory()->create(['speaking_recording_id' => $recording->id, 'seq' => 0]));
        RecordingSegment::factory()->create(['speaking_recording_id' => $recording->id, 'seq' => 1]);
    }

    public function test_attempt_and_question_restrict_deletion(): void
    {
        $recording = SpeakingRecording::factory()->create();
        $this->assertRejected(fn () => ExamAttempt::query()->whereKey($recording->exam_attempt_id)->delete());
        $this->assertRejected(fn () => Question::query()->whereKey($recording->question_id)->delete());
        $this->assertRejected(fn () => SpeakingRecording::factory()->create(['exam_attempt_id' => 999999]));
        $this->assertRejected(fn () => SpeakingRecording::factory()->create(['question_id' => 999999]));
    }

    public function test_segments_cascade_with_recording_and_come_ordered(): void
    {
        $recording = SpeakingRecording::factory()->create();
        foreach ([2, 0, 1] as $seq) {
            RecordingSegment::factory()->create(['speaking_recording_id' => $recording->id, 'seq' => $seq]);
        }
        $this->assertSame([0, 1, 2], $recording->segments->pluck('seq')->all());

        $recording->delete();
        $this->assertSame(0, RecordingSegment::query()->count());
    }

    public function test_enum_transitions(): void
    {
        $this->assertTrue(RecordingStatus::RECORDING->canTransitionTo(RecordingStatus::UPLOADING));
        $this->assertTrue(RecordingStatus::ASSEMBLING->canTransitionTo(RecordingStatus::COMPLETE));
        $this->assertTrue(RecordingStatus::COMPLETE->canTransitionTo(RecordingStatus::DELETED));
        $this->assertFalse(RecordingStatus::COMPLETE->canTransitionTo(RecordingStatus::RECORDING));
        $this->assertFalse(RecordingStatus::DELETED->canTransitionTo(RecordingStatus::COMPLETE));
        $this->assertFalse(RecordingStatus::RECORDING->canTransitionTo(RecordingStatus::COMPLETE));
        $this->assertTrue(RecordingSegmentStatus::RECEIVED->canTransitionTo(RecordingSegmentStatus::ASSEMBLED));
        $this->assertFalse(RecordingSegmentStatus::ASSEMBLED->canTransitionTo(RecordingSegmentStatus::RECEIVED));
    }

    public function test_scopes_and_relations(): void
    {
        $attempt = ExamAttempt::factory()->create();
        $expired = SpeakingRecording::factory()->complete()->create([
            'exam_attempt_id' => $attempt->id, 'retain_until' => now()->subDay()]);
        $kept = SpeakingRecording::factory()->complete()->create(['retain_until' => now()->addMonth()]);
        $deleted = SpeakingRecording::factory()->create([
            'exam_attempt_id' => $attempt->id, 'status' => RecordingStatus::DELETED, 'retain_until' => now()->subDay(),
            'deleted_at' => now(), 'deleted_reason' => RecordingDeleteReason::RETENTION]);

        $this->assertEqualsCanonicalizing([$expired->id, $deleted->id], SpeakingRecording::forAttempt($attempt)->pluck('id')->all());
        $this->assertEqualsCanonicalizing([$expired->id, $kept->id], SpeakingRecording::live()->pluck('id')->all());
        $this->assertSame([$expired->id], SpeakingRecording::expiredRetention()->pluck('id')->all());
        $this->assertSame(RecordingDeleteReason::RETENTION, $deleted->fresh()->deleted_reason);
        $this->assertSame(2, $attempt->recordings()->count());
        $this->assertSame(1, $expired->question->recordings()->count());
    }

    public function test_internal_fields_are_hidden(): void
    {
        $array = SpeakingRecording::factory()->complete()->create()->toArray();
        foreach (['id', 'disk', 'path', 'sha256', 'client_recording_id', 'exam_attempt_id'] as $key) {
            $this->assertArrayNotHasKey($key, $array);
        }
        $this->assertArrayHasKey('public_id', $array);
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
