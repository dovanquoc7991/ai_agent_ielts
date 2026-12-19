<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\ExamSet;
use App\Models\User;
use Database\Seeders\SpeakingSampleSeeder;
use Illuminate\Support\Facades\DB;

/** The Speaking sample exam: seeded once, startable through the real student API when SPEAKING is served. */
class SpeakingSampleSeederTest extends AttemptTestCase
{
    public function test_the_sample_speaking_practice_is_seeded_idempotently_and_startable(): void
    {
        config(['exam.served_skills' => ['LISTENING', 'READING', 'SPEAKING']]);
        User::factory()->admin()->create();
        $this->seed(SpeakingSampleSeeder::class);
        $this->seed(SpeakingSampleSeeder::class);
        $set = ExamSet::where('slug', 'sample-speaking-practice')->firstOrFail();
        $this->assertSame(1, $set->versions()->count());

        $user = $this->student();
        $start = $this->startAttempt($user, 'sample-speaking-practice', ExamMode::SKILL_TEST)->assertCreated();
        $parts = $start->json('data.content.sections.0.parts');
        $this->assertSame(['SPEAKING_PART_1', 'SPEAKING_PART_2', 'SPEAKING_PART_3'], array_map(fn ($p) => $p['items'][0]['group']['question_type'], $parts));
        $this->assertGreaterThanOrEqual(3, count($parts[0]['items'][0]['group']['questions']));
        $cue = $parts[1]['items'][0]['group']['questions'][0];
        $this->assertCount(4, $cue['payload']['bullets']);
        $this->assertSame(60, $cue['timing']['prep_seconds']);
        $this->assertSame(120, $cue['timing']['response_seconds']);
        $this->assertNotNull($start->json('data.deadline_at'));
    }

    public function test_an_older_local_build_is_upgraded_to_a_new_published_version(): void
    {
        User::factory()->admin()->create();
        $this->seed(SpeakingSampleSeeder::class);
        DB::table('questions')->where('payload->prep_seconds', 60)->update(['payload' => DB::raw("JSON_REMOVE(payload, '$.prep_seconds')")]);
        $this->seed(SpeakingSampleSeeder::class);
        $this->seed(SpeakingSampleSeeder::class);

        $set = ExamSet::where('slug', 'sample-speaking-practice')->firstOrFail();
        $this->assertSame(2, $set->versions()->count());
        $this->assertSame(2, $set->currentVersion->version);
    }
}
