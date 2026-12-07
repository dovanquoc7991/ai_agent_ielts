<?php

namespace Tests\Feature\Exams;

use App\Enums\Module;
use App\Enums\Skill;
use App\Services\Exams\BandEstimator;
use Database\Seeders\BandConversionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** ADR-018 practice band estimate: raw scaled to /40, row with the largest raw_min <= scaled (seeded indicative tables). */
class BandEstimatorTest extends TestCase
{
    use RefreshDatabase;

    private BandEstimator $bands;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(BandConversionSeeder::class);
        $this->bands = app(BandEstimator::class);
    }

    public function test_raw_is_scaled_to_forty_before_the_lookup(): void
    {
        // 8/10 -> 32/40 -> Listening 7.5 (raw_min 32), Reading Academic 7.0 (raw_min 30)
        $this->assertSame(7.5, $this->bands->estimate(Skill::LISTENING, Module::ACADEMIC, 8, 10));
        $this->assertSame(7.0, $this->bands->estimate(Skill::READING, Module::ACADEMIC, 8, 10));
        // 11 questions: 9/11 * 40 = 32.7 -> 33 -> Reading Academic 7.5
        $this->assertSame(7.5, $this->bands->estimate(Skill::READING, Module::ACADEMIC, 9, 11));
        // fractional raw (decimal marks) and clamping
        $this->assertSame(9.0, $this->bands->estimate(Skill::LISTENING, null, 40, 40));
        $this->assertSame(9.0, $this->bands->estimate(Skill::LISTENING, null, 45, 40));
        $this->assertSame(0.0, $this->bands->estimate(Skill::LISTENING, null, -3, 40));
    }

    public function test_boundaries_pick_the_largest_raw_min_not_above_the_scaled_score(): void
    {
        $this->assertSame(7.0, $this->bands->estimate(Skill::LISTENING, null, 31, 40));
        $this->assertSame(7.5, $this->bands->estimate(Skill::LISTENING, null, 32, 40));
        $this->assertSame(8.5, $this->bands->estimate(Skill::LISTENING, null, 38, 40));
        $this->assertSame(9.0, $this->bands->estimate(Skill::LISTENING, null, 39, 40));
        $this->assertSame(2.5, $this->bands->estimate(Skill::LISTENING, null, 4, 40));
        $this->assertSame(0.0, $this->bands->estimate(Skill::LISTENING, null, 3, 40));
        $this->assertSame(0.0, $this->bands->estimate(Skill::LISTENING, null, 0, 40));
    }

    public function test_module_mapping(): void
    {
        // 30/40: Listening (any module) 7.0, Reading Academic 7.0, Reading General Training 6.0
        foreach ([null, Module::ACADEMIC, Module::GENERAL_TRAINING, Module::BOTH] as $module) {
            $this->assertSame(7.0, $this->bands->estimate(Skill::LISTENING, $module, 30, 40));
        }
        $this->assertSame(7.0, $this->bands->estimate(Skill::READING, Module::ACADEMIC, 30, 40));
        $this->assertSame(7.0, $this->bands->estimate(Skill::READING, Module::BOTH, 30, 40));
        $this->assertSame(7.0, $this->bands->estimate(Skill::READING, null, 30, 40));
        $this->assertSame(6.0, $this->bands->estimate(Skill::READING, Module::GENERAL_TRAINING, 30, 40));
    }

    public function test_writing_speaking_and_empty_maximum_have_no_band(): void
    {
        $this->assertNull($this->bands->estimate(Skill::WRITING, null, 7, 9));
        $this->assertNull($this->bands->estimate(Skill::SPEAKING, null, 7, 9));
        $this->assertNull($this->bands->estimate(Skill::LISTENING, null, 0, 0));
    }
}
