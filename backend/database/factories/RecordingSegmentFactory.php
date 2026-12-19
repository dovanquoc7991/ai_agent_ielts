<?php

namespace Database\Factories;

use App\Enums\RecordingSegmentStatus;
use App\Models\RecordingSegment;
use App\Models\SpeakingRecording;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<RecordingSegment> */
class RecordingSegmentFactory extends Factory
{
    protected $model = RecordingSegment::class;

    public function definition(): array
    {
        return [
            'speaking_recording_id' => SpeakingRecording::factory(),
            'seq' => 0,
            'size_bytes' => 30000,
            'status' => RecordingSegmentStatus::RECEIVED,
            'received_at' => now(),
        ];
    }
}
