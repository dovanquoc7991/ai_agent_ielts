<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Vocabulary Track VT-5 schema checks: user_badges and user_quests (GAM-24). */
class VocabularyAchievementSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_columns_keys_and_foreign_keys(): void
    {
        $this->assertTrue(Schema::hasColumns('user_badges', ['user_id', 'badge_key', 'awarded_at']));
        $this->assertTrue(Schema::hasColumns('user_quests', ['id', 'user_id', 'quest_key', 'period_key', 'progress', 'target', 'completed_at']));
        $this->assertTrue(collect(Schema::getColumns('user_quests'))->keyBy('name')['completed_at']['nullable']);

        $idx = fn (string $t) => collect(Schema::getIndexes($t));
        $this->assertSame(['user_id', 'badge_key'], $idx('user_badges')->firstWhere('primary', true)['columns']);
        $this->assertContains(['user_id', 'quest_key', 'period_key'], $idx('user_quests')->where('unique', true)->pluck('columns')->all());
        foreach (['user_badges', 'user_quests'] as $t) {
            $fk = Schema::getForeignKeys($t)[0];
            $this->assertSame(['users', 'cascade'], [$fk['foreign_table'], strtolower($fk['on_delete'])]);
        }
    }

    public function test_duplicates_are_rejected_and_deleting_the_account_removes_the_rows(): void
    {
        $user = User::factory()->create();
        DB::table('user_badges')->insert(['user_id' => $user->id, 'badge_key' => 'first_review']);
        $quest = ['user_id' => $user->id, 'quest_key' => 'review_10', 'period_key' => '2026-12-08', 'target' => 10];
        DB::table('user_quests')->insert($quest);
        $this->assertSame(0, DB::table('user_badges')->insertOrIgnore(['user_id' => $user->id, 'badge_key' => 'first_review']));
        $this->assertSame(0, DB::table('user_quests')->insertOrIgnore($quest));
        try {
            DB::table('user_quests')->insert($quest);
            $this->fail('Expected the unique key to reject the duplicate.');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
        $this->assertSame(0, (int) DB::table('user_quests')->value('progress'));

        DB::table('users')->where('id', $user->id)->delete();
        $this->assertSame(0, DB::table('user_badges')->count() + DB::table('user_quests')->count());
    }
}
