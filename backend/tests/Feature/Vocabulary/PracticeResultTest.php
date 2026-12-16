<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\UserWordState;
use App\Enums\VocabWordStatus;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabWord;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class PracticeResultTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/practice-results';

    private const WORDS = '/api/v1/vocabulary/my-words';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(CarbonImmutable::parse('2026-12-08 12:00', 'Asia/Ho_Chi_Minh'));
    }

    private function owned(?string $dueOn, int $box = 3, ?User $user = null): UserWord
    {
        return UserWord::factory()->create([
            'user_id' => ($user ?? $this->learner)->id, 'state' => UserWordState::REVIEWING, 'box' => $box, 'due_on' => $dueOn, 'reps' => 2,
        ]);
    }

    private function outcome(UserWord $w, bool $correct): array
    {
        return ['client_event_id' => (string) Str::ulid(), 'user_word_id' => $w->public_id, 'correct' => $correct];
    }

    public function test_guest_is_401_and_the_body_is_validated(): void
    {
        $this->postJson(self::URL, [])->assertStatus(401);
        $this->actingAs($this->learner);
        $this->postJson(self::URL, ['results' => [['user_word_id' => 'x', 'correct' => 'maybe']]])->assertStatus(422);
    }

    public function test_a_right_answer_makes_a_word_that_needs_review_learned_again(): void
    {
        $w = $this->owned('2026-12-07');
        $this->actingAs($this->learner);

        $this->postJson(self::URL, ['results' => [$this->outcome($w, true)]])->assertOk()->assertJsonPath('data.due', 0);

        $w->refresh();
        $this->assertSame(4, $w->box);
        $this->assertSame('2026-12-16', $w->due_on->toDateString()); // box 4: 8 days
    }

    public function test_a_missed_word_needs_review_today_and_is_listed_once(): void
    {
        $w = $this->owned('2026-12-20', 2);
        $due = $this->owned('2026-12-01');
        $this->actingAs($this->learner);

        $this->postJson(self::URL, ['results' => [$this->outcome($w, false)]])->assertOk()->assertJsonPath('data.due', 2);

        $this->assertSame('2026-12-08', $w->refresh()->due_on->toDateString());
        $this->assertSame(1, $w->box);
        $this->getJson(self::WORDS.'?due=1')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $due->public_id)->assertJsonPath('counts.due', 2);
    }

    public function test_words_answered_wrong_are_listed_apart_from_words_due_by_time(): void
    {
        $wrong = $this->owned('2026-12-20', 2);
        $due = $this->owned('2026-12-01');
        $this->actingAs($this->learner);
        $this->postJson(self::URL, ['results' => [$this->outcome($wrong, false)]])->assertOk();

        $this->getJson(self::WORDS.'?missed=1')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $wrong->public_id)->assertJsonPath('counts.missed', 1)->assertJsonPath('counts.due', 2);
        $this->getJson(self::WORDS.'?due=1&missed=0')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $due->public_id);

        // Answered right again: no longer a wrong word.
        $this->travel(1)->minutes();
        $this->postJson(self::URL, ['results' => [$this->outcome($wrong, true)]])->assertOk();
        $this->getJson(self::WORDS.'?missed=1')->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('counts.missed', 0);
    }

    public function test_a_right_answer_for_a_word_that_is_not_due_changes_nothing(): void
    {
        $w = $this->owned('2026-12-20');
        $this->actingAs($this->learner);

        $this->postJson(self::URL, ['results' => [$this->outcome($w, true)]])->assertOk();

        $this->assertSame(3, $w->refresh()->box);
        $this->assertSame('2026-12-20', $w->due_on->toDateString());
    }

    public function test_replays_foreign_words_and_hearts(): void
    {
        $w = $this->owned('2026-12-07');
        $foreign = $this->owned('2026-12-07', 3, $this->admin);
        $this->actingAs($this->learner);
        $r = $this->outcome($w, false);

        $this->postJson(self::URL, ['results' => [$r, $this->outcome($foreign, false)]])->assertOk();
        $this->postJson(self::URL, ['results' => [$r]])->assertOk();

        $this->assertSame(1, $w->refresh()->lapses);
        $this->assertSame(1, DB::table('vocab_reviews')->where('user_id', $this->learner->id)->count());
        $this->assertSame(3, $foreign->refresh()->box);
        $this->assertSame(0, DB::table('daily_heart_usages')->where('user_id', $this->learner->id)->sum('used_count'));
    }

    public function test_every_answered_word_earns_xp_and_quest_progress_once(): void
    {
        $due = $this->owned('2026-12-01');
        $notDue = $this->owned('2026-12-20');
        $unsaved = VocabWord::factory()->create(['status' => VocabWordStatus::PUBLISHED]);
        $results = [
            $this->outcome($due, true),
            $this->outcome($notDue, true),
            ['client_event_id' => (string) Str::ulid(), 'word_id' => $unsaved->public_id, 'correct' => false],
            ['client_event_id' => (string) Str::ulid(), 'word_id' => (string) Str::ulid(), 'correct' => true], // no such word
        ];
        $this->actingAs($this->learner);

        $this->postJson(self::URL, ['results' => $results])->assertOk();
        $this->postJson(self::URL, ['results' => $results])->assertOk(); // a retry pays nothing

        $this->assertSame(3, (int) DB::table('user_gamification')->value('xp_total'));
        $this->assertSame(3, (int) DB::table('daily_activity')->value('reviews'));
        $this->assertSame(3, (int) DB::table('user_quests')->where('quest_key', 'review_10')->value('progress'));
    }
}
