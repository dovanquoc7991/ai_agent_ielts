<?php

namespace Database\Factories;

use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ScoringRecord> */
class ScoringRecordFactory extends Factory
{
    protected $model = ScoringRecord::class;

    public function definition(): array
    {
        return [
            'exam_attempt_id' => ExamAttempt::factory(),
            'skill' => Skill::WRITING,
            'scope' => ScoringScope::SECTION,
            'source' => ScoringSource::AI,
            'status' => ScoringStatus::PENDING,
        ];
    }
}
