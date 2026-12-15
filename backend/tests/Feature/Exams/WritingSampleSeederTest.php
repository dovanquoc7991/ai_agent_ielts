<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\ExamSet;
use App\Models\User;
use Database\Seeders\WritingSampleSeeder;
use Illuminate\Support\Facades\DB;

/** The Writing sample exam: seeded once, listed and startable through the real student API. */
class WritingSampleSeederTest extends AttemptTestCase
{
    public function test_the_sample_writing_practice_is_seeded_idempotently_and_startable(): void
    {
        config(['exam.served_skills' => ['LISTENING', 'READING', 'WRITING']]);
        User::factory()->admin()->create();
        $this->seed(WritingSampleSeeder::class);
        $this->seed(WritingSampleSeeder::class);
        $set = ExamSet::where('slug', 'sample-writing-practice')->firstOrFail();
        $this->assertSame(1, ExamSet::where('slug', 'sample-writing-practice')->count());
        $this->assertSame(1, $set->versions()->count());

        $user = $this->student();
        $this->actingAs($user)->getJson('/api/v1/exams?skill=WRITING')->assertOk()
            ->assertJsonPath('data.0.slug', 'sample-writing-practice')->assertJsonPath('data.0.access.allowed', true);

        $start = $this->startAttempt($user, 'sample-writing-practice', ExamMode::SKILL_TEST)->assertCreated();
        $this->assertNotNull($start->json('data.deadline_at')); // the 60-minute Writing timer (exam.section_seconds.WRITING)
        $items = $start->json('data.content.sections.0.parts.0.items');
        $this->assertSame(['WRITING_TASK_1_ACADEMIC', 'WRITING_TASK_2'], array_column(array_column($items, 'group'), 'question_type'));
        $this->assertSame([150, 250], array_map(fn ($i) => $i['group']['payload']['min_words'], $items));
        $this->assertSame([20, 40], array_map(fn ($i) => $i['group']['payload']['suggested_minutes'], $items));
        $this->assertNotEmpty($items[0]['group']['payload']['image_asset_id']);
        $this->assertArrayNotHasKey('image_asset_id', $items[1]['group']['payload']);
        $this->assertStringContainsString('**The world of work is changing rapidly', $items[1]['group']['questions'][0]['payload']['prompt']);
    }

    public function test_an_older_local_build_is_upgraded_to_a_new_published_version(): void
    {
        User::factory()->admin()->create();
        $this->seed(WritingSampleSeeder::class);
        // Simulate the earlier sample, which had no minutes hint on Task 1.
        DB::table('question_groups')->where('question_type', 'WRITING_TASK_1_ACADEMIC')->update(['payload' => DB::raw("JSON_REMOVE(payload, '$.suggested_minutes')")]);
        $this->seed(WritingSampleSeeder::class);
        $this->seed(WritingSampleSeeder::class);

        $set = ExamSet::where('slug', 'sample-writing-practice')->firstOrFail();
        $this->assertSame(2, $set->versions()->count());
        $this->assertSame(2, $set->currentVersion->version);
    }
}
