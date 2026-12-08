<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Data migration 2026_12_11_100000: the stored PRACTICE mode value becomes SKILL_TEST everywhere (and back on down()). */
class SkillTestModeMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_practice_values_are_renamed_to_skill_test_and_back(): void
    {
        $userId = User::factory()->create()->id;
        $set = fn (string $slug, string $kind, ?string $skill) => DB::table('exam_sets')->insertGetId([
            'public_id' => (string) Str::ulid(), 'slug' => $slug, 'title' => $slug, 'kind' => $kind, 'skill' => $skill,
            'module' => 'ACADEMIC', 'created_by' => $userId, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $practiceSet = $set('legacy-practice', 'PRACTICE', 'LISTENING');
        $partSet = $set('legacy-part', 'PART_TEST', 'READING');

        $config = ['PRACTICE' => ['audio' => ['replay' => true], 'timer' => ['scope' => 'none'], 'review' => ['notes' => false]], 'PART_TEST' => ['timer' => ['seconds' => 600]]];
        $snapshot = ['timer' => ['scope' => 'none', 'seconds' => null, 'enforced' => false]];
        $mixed = DB::table('exam_versions')->insertGetId([
            'exam_set_id' => $practiceSet, 'version' => 1, 'allowed_modes' => json_encode(['PRACTICE', 'PART_TEST']),
            'config' => json_encode($config), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $untouched = DB::table('exam_versions')->insertGetId([
            'exam_set_id' => $partSet, 'version' => 1, 'allowed_modes' => json_encode(['PART_TEST']), 'config' => null,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $attempt = fn (int $versionId, string $mode, string $key) => DB::table('exam_attempts')->insertGetId([
            'public_id' => (string) Str::ulid(), 'user_id' => $userId, 'exam_version_id' => $versionId, 'mode' => $mode,
            'config_snapshot' => json_encode($snapshot), 'start_key' => $key, 'started_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $practiceAttempt = $attempt($mixed, 'PRACTICE', 'k-1');
        $partAttempt = $attempt($untouched, 'PART_TEST', 'k-2');

        $migration = require database_path('migrations/2026_12_11_100000_rename_practice_mode_to_skill_test.php');
        $migration->up();

        $this->assertSame('SKILL_TEST', DB::table('exam_sets')->where('id', $practiceSet)->value('kind'));
        $this->assertSame('PART_TEST', DB::table('exam_sets')->where('id', $partSet)->value('kind'));
        $this->assertSame('SKILL_TEST', DB::table('exam_attempts')->where('id', $practiceAttempt)->value('mode'));
        $this->assertSame('PART_TEST', DB::table('exam_attempts')->where('id', $partAttempt)->value('mode'));
        $row = DB::table('exam_versions')->where('id', $mixed)->first();
        $this->assertSame(['SKILL_TEST', 'PART_TEST'], json_decode($row->allowed_modes, true));
        // Practice-era timer/audio/feedback overrides are dropped; other overrides are kept.
        $this->assertEquals(['SKILL_TEST' => ['review' => ['notes' => false]], 'PART_TEST' => ['timer' => ['seconds' => 600]]], json_decode($row->config, true));
        $other = DB::table('exam_versions')->where('id', $untouched)->first();
        $this->assertSame(['PART_TEST'], json_decode($other->allowed_modes, true));
        $this->assertNull($other->config);
        // The attempt keeps the rules it started with.
        $this->assertSame($snapshot, json_decode(DB::table('exam_attempts')->where('id', $practiceAttempt)->value('config_snapshot'), true));

        $migration->up(); // idempotent: nothing left to rename
        $this->assertSame(['SKILL_TEST', 'PART_TEST'], json_decode(DB::table('exam_versions')->where('id', $mixed)->value('allowed_modes'), true));

        $migration->down();

        $this->assertSame('PRACTICE', DB::table('exam_sets')->where('id', $practiceSet)->value('kind'));
        $this->assertSame('PRACTICE', DB::table('exam_attempts')->where('id', $practiceAttempt)->value('mode'));
        $row = DB::table('exam_versions')->where('id', $mixed)->first();
        $this->assertSame(['PRACTICE', 'PART_TEST'], json_decode($row->allowed_modes, true));
        $this->assertEquals(['PRACTICE' => ['review' => ['notes' => false]], 'PART_TEST' => ['timer' => ['seconds' => 600]]], json_decode($row->config, true));
        $this->assertSame('PART_TEST', DB::table('exam_attempts')->where('id', $partAttempt)->value('mode'));
    }
}
