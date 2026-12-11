<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\User;
use App\Models\XpLedgerEntry;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** XP, quests, badges and the /gamification API for activities outside the vocabulary pages. */
class GamificationRewardsTest extends AttemptTestCase
{
    private const URL = '/api/v1/gamification';

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-09 12:00', 'Asia/Ho_Chi_Minh')); // a Wednesday
        $this->makeExam(ExamMode::PART_TEST);
        $this->user = $this->student();
    }

    /** Submits a new attempt with the first `$answered` of the 11 correct answers. */
    private function submitWith(int $answered): string
    {
        $id = $this->begin($this->user);
        $this->putAnswers($this->user, $id, array_slice($this->allCorrect(), 0, $answered))->assertOk();
        $this->submitAttempt($this->user, $id)->assertOk();

        return $id;
    }

    private function overview(): array
    {
        return $this->actingAs($this->user)->getJson(self::URL)->assertOk()->json('data');
    }

    private function quest(array $data, string $period, string $key): array
    {
        return collect($data['quests'][$period])->firstWhere('key', $key);
    }

    public function test_a_submitted_attempt_earns_its_own_xp_and_the_quest_bonus_apart_once(): void
    {
        $id = $this->submitWith(6); // 6 of 11 is at least half
        $this->submitAttempt($this->user, $id)->assertOk(); // replay

        $data = $this->overview();
        $this->assertSame(['date' => '2026-12-09', 'activity_xp' => 20, 'quest_xp' => 30], $data['today']);
        $this->assertSame(75, $data['xp_total']); // 20 for the test, 30 for the quest, 25 for the first exam medal
        $this->assertTrue($this->quest($data, 'daily', 'exam_day')['completed']);
        $this->assertSame(1, $this->quest($data, 'weekly', 'week_exams_2')['progress']);
        $this->assertSame(1, $this->quest($data, 'weekly', 'week_exam_skills')['progress']);
        $this->assertTrue(collect($data['badges'])->firstWhere('key', 'first_exam')['earned']);
        $this->assertSame(1, XpLedgerEntry::query()->where('dedupe_key', 'exam:'.$id)->count());
    }

    public function test_an_attempt_answered_below_half_earns_nothing(): void
    {
        $this->submitWith(5);

        $data = $this->overview();
        $this->assertSame(0, $data['xp_total']);
        $this->assertSame(0, $this->quest($data, 'daily', 'exam_day')['progress']);
        $this->assertFalse(collect($data['badges'])->firstWhere('key', 'first_exam')['earned']);
    }

    public function test_weekly_quests_start_again_on_monday(): void
    {
        $this->submitWith(11);
        $this->travelTo(CarbonImmutable::parse('2026-12-14 09:00', 'Asia/Ho_Chi_Minh'));

        $data = $this->overview();
        $this->assertSame(0, $this->quest($data, 'weekly', 'week_exams_2')['progress']);
        $this->assertSame(0, $data['today']['activity_xp']);
    }

    public function test_study_time_completes_its_daily_quest(): void
    {
        DB::table('daily_activity')->insert(['user_id' => $this->user->id, 'day_key' => '2026-12-09', 'study_seconds' => 899]);
        $this->actingAs($this->user)->postJson('/api/v1/progress/heartbeat', ['active' => true])->assertNoContent();
        $this->travel(5)->seconds();
        $this->actingAs($this->user)->postJson('/api/v1/progress/heartbeat', ['active' => true])->assertNoContent();

        $data = $this->overview();
        $this->assertTrue($this->quest($data, 'daily', 'study_15')['completed']);
        $this->assertSame(15, $data['today']['quest_xp']);
    }

    public function test_saving_a_new_word_counts_but_bringing_a_deleted_one_back_does_not(): void
    {
        $word = ['term' => 'resilient', 'meaning' => 'kien cuong'];
        $id = $this->actingAs($this->user)->postJson('/api/v1/vocabulary/my-words', $word)->assertCreated()->json('data.id');
        $this->deleteJson("/api/v1/vocabulary/my-words/$id")->assertSuccessful();
        $this->postJson('/api/v1/vocabulary/my-words', $word)->assertSuccessful();

        $this->assertSame(1, $this->quest($this->overview(), 'daily', 'save_words_5')['progress']);
    }

    public function test_level_aura_and_the_show_aura_choice(): void
    {
        DB::table('user_gamification')->insert(['user_id' => $this->user->id, 'xp_total' => 4500, 'level' => 10]);
        $this->actingAs($this->user)->getJson(self::URL.'/level')->assertOk()
            ->assertJsonPath('data.level', 10)->assertJsonPath('data.aura_tier', 2)->assertJsonPath('data.show_aura', true);

        $this->putJson(self::URL.'/settings', ['show_aura' => false])->assertOk()->assertJsonPath('data.show_aura', false);
        $this->putJson(self::URL.'/settings', [])->assertUnprocessable()->assertJsonValidationErrors('show_aura');

        // Each learner sees and changes only their own.
        $this->actingAs($this->student())->getJson(self::URL.'/level')->assertOk()
            ->assertJsonPath('data.level', 1)->assertJsonPath('data.show_aura', true);
    }

    public function test_a_band_unlocks_its_medals_and_only_an_earned_title_can_be_worn(): void
    {
        $this->actingAs($this->user)->putJson(self::URL.'/settings', ['title_key' => 'first_exam'])->assertUnprocessable()->assertJsonValidationErrors('title_key');

        $this->submitWith(11);
        $badges = collect($this->overview()['badges']);
        $exam = $badges->firstWhere('key', 'first_exam');
        $this->assertSame(['exam', 1, true], [$exam['family'], $exam['tier'], $exam['earned']]);
        $band = (float) DB::table('scoring_records')->max('band');
        foreach ([55, 65, 70, 80] as $target) {
            $this->assertSame($band * 10 >= $target, $badges->firstWhere('key', "reading_$target")['earned'], "band $band against $target");
        }

        $this->putJson(self::URL.'/settings', ['title_key' => 'first_exam'])->assertOk()->assertJsonPath('data.title_key', 'first_exam')->assertJsonPath('data.show_aura', true);
        $this->putJson(self::URL.'/settings', ['title_key' => 'exams_100'])->assertUnprocessable();
        $this->putJson(self::URL.'/settings', ['title_key' => null])->assertOk()->assertJsonPath('data.title_key', null);
        // A milestone has no title, and another learner cannot wear one they did not earn.
        $this->actingAs($this->student())->putJson(self::URL.'/settings', ['title_key' => 'first_exam'])->assertUnprocessable();
    }

    public function test_a_target_reached_before_the_badge_was_checked_is_awarded_on_reading_once(): void
    {
        DB::table('user_gamification')->insert(['user_id' => $this->user->id, 'xp_total' => 4500, 'level' => 10]);

        $data = $this->overview();
        $this->assertTrue(collect($data['badges'])->firstWhere('key', 'level_10')['earned']);
        $this->assertSame([4525, 0], [$data['xp_total'], $data['today']['activity_xp']]);
        $this->assertSame(4525, $this->overview()['xp_total']);
        $this->assertSame(1, XpLedgerEntry::query()->where('dedupe_key', 'badge:level_10')->count());
    }

    public function test_guests_and_unfinished_onboarding_are_refused(): void
    {
        $this->getJson(self::URL)->assertUnauthorized();
        $this->actingAs(User::factory()->create(['onboarding_completed_at' => null]))->getJson(self::URL)->assertForbidden();
    }
}
