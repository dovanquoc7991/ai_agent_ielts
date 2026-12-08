<?php

namespace Database\Factories;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use App\Enums\ResultStatus;
use App\Models\ExamAttempt;
use App\Models\ExamVersion;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<ExamAttempt> */
class ExamAttemptFactory extends Factory
{
    protected $model = ExamAttempt::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'exam_version_id' => ExamVersion::factory(),
            'mode' => ExamMode::SKILL_TEST,
            'status' => AttemptStatus::IN_PROGRESS,
            'result_status' => ResultStatus::PENDING,
            'config_snapshot' => ['autosave' => ['grace_seconds' => 10]],
            'start_key' => Str::random(24),
            'active_client_id' => 'client-'.Str::lower(Str::random(8)),
            'started_at' => now(),
        ];
    }
}
