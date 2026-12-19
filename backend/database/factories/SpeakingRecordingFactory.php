<?php

namespace Database\Factories;

use App\Enums\RecordingStatus;
use App\Models\ExamAttempt;
use App\Models\Question;
use App\Models\SpeakingRecording;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<SpeakingRecording> */
class SpeakingRecordingFactory extends Factory
{
    protected $model = SpeakingRecording::class;

    public function definition(): array
    {
        return [
            'exam_attempt_id' => ExamAttempt::factory(),
            'question_id' => Question::factory(),
            'client_recording_id' => (string) Str::uuid(),
            'take_no' => 1,
            'status' => RecordingStatus::RECORDING,
            'mime_type' => 'audio/webm;codecs=opus',
            'disk' => 'recordings',
        ];
    }

    public function complete(): static
    {
        return $this->state(fn () => [
            'status' => RecordingStatus::COMPLETE,
            'duration_ms' => 30000,
            'size_bytes' => 180000,
            'sha256' => hash('sha256', Str::random(16)),
            'segment_count' => 6,
            'path' => 'recordings/'.Str::lower(Str::random(12)).'.webm',
            'finalized_at' => now(),
        ]);
    }
}
