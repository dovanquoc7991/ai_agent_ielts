<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabWord;
use App\Services\Vocabulary\DeckStepService;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;

class RoadmapTest extends VocabularyTestCase
{
    private const DECKS = '/api/v1/vocabulary/decks';

    private const MAP = '/api/v1/vocabulary/roadmap';

    private function deck(int $words, array $over = [], float $band = 5.0): VocabDeck
    {
        $level = $over['ielts_level'] ?? null;
        unset($over['ielts_level']);
        $deck = VocabDeck::factory()->create($over + ['status' => 'PUBLISHED']);
        $deck->forceFill(['ielts_level' => $level])->save();
        foreach (VocabWord::factory()->count($words)->create(['status' => 'PUBLISHED', 'band_min' => $band]) as $i => $w) {
            VocabDeckWord::create(['deck_id' => $deck->id, 'word_id' => $w->id, 'position' => $i + 1]);
        }

        return $deck;
    }

    private function finish(VocabDeck $deck, string $kind, int $number, int $correct, int $total)
    {
        return $this->postJson(self::DECKS."/{$deck->public_id}/steps", compact('kind', 'number', 'correct', 'total'));
    }

    /** @return array<string, array{int, list<string>}> */
    public static function splits(): array
    {
        return [
            'no words' => [0, []],
            'fewer words than a session' => [3, ['S1:1-3', 'Q1:1-3/3']],
            'a short last group joins the one before' => [14, ['S1:1-14', 'Q1:1-14/14']],
            'a last group of five stands alone' => [15, ['S1:1-10', 'S2:11-15', 'Q1:1-15/15']],
            '30 words need one quiz only' => [30, ['S1:1-10', 'S2:11-20', 'S3:21-30', 'Q1:1-30/20']],
            '49 words' => [49, ['S1:1-10', 'S2:11-20', 'S3:21-30', 'Q1:1-30/20', 'S4:31-40', 'S5:41-49', 'Q2:31-49/19']],
            '50 words' => [50, ['S1:1-10', 'S2:11-20', 'S3:21-30', 'Q1:1-30/20', 'S4:31-40', 'S5:41-50', 'Q2:31-50/20']],
            '51 words' => [51, ['S1:1-10', 'S2:11-20', 'S3:21-30', 'Q1:1-30/20', 'S4:31-40', 'S5:41-51', 'Q2:31-51/20']],
        ];
    }

    #[DataProvider('splits')]
    public function test_a_deck_is_split_into_sessions_and_quizzes(int $words, array $expected): void
    {
        $steps = array_map(fn ($s) => $s['kind']->value[0]."{$s['number']}:{$s['from']}-{$s['to']}".($s['kind']->value === 'QUIZ' ? "/{$s['questions']}" : ''), app(DeckStepService::class)->plan($words));

        $this->assertSame($expected, $steps);
    }

    public function test_guest_is_401(): void
    {
        $this->getJson(self::MAP)->assertStatus(401);
        $this->postJson(self::DECKS.'/'.str_repeat('A', 26).'/steps', [])->assertStatus(401);
    }

    public function test_steps_unlock_in_order_and_fill_the_progress(): void
    {
        $deck = $this->deck(15);
        $this->actingAs($this->learner);

        $this->getJson(self::DECKS."/{$deck->public_id}")->assertOk()
            ->assertJsonPath('data.progress', ['steps_done' => 0, 'steps_total' => 3, 'percent' => 0, 'status' => 'NOT_STARTED'])
            ->assertJsonPath('data.steps.0', ['kind' => 'SESSION', 'number' => 1, 'from' => 1, 'to' => 10, 'questions' => 10, 'completed' => false, 'unlocked' => true, 'best_correct' => null, 'best_total' => null])
            ->assertJsonPath('data.steps.1.unlocked', false)->assertJsonPath('data.steps.2.kind', 'QUIZ');

        $this->finish($deck, 'SESSION', 2, 5, 5)->assertStatus(422)->assertJsonPath('reason', 'step_locked');
        $this->finish($deck, 'QUIZ', 1, 5, 5)->assertStatus(422)->assertJsonPath('reason', 'step_locked');
        $this->finish($deck, 'SESSION', 1, 0, 10)->assertOk() // any score completes a step
            ->assertJsonPath('data.progress.percent', 33)->assertJsonPath('data.progress.status', 'IN_PROGRESS')->assertJsonPath('data.steps.1.unlocked', true);
        $this->finish($deck, 'SESSION', 2, 5, 5)->assertOk()->assertJsonPath('data.progress.percent', 66);
        $this->finish($deck, 'QUIZ', 1, 12, 15)->assertOk()->assertJsonPath('data.progress.percent', 100)->assertJsonPath('data.progress.status', 'COMPLETED');
    }

    public function test_repeating_a_step_keeps_one_row_the_best_score_and_the_first_completion(): void
    {
        $deck = $this->deck(8);
        $this->actingAs($this->learner);
        $this->travelTo(now()->startOfSecond());
        $first = now()->toDateTimeString();

        $this->finish($deck, 'SESSION', 1, 5, 8)->assertOk();
        $this->travel(5)->minutes();
        $this->finish($deck, 'SESSION', 1, 7, 8)->assertOk()->assertJsonPath('data.steps.0.best_correct', 7);
        $this->finish($deck, 'SESSION', 1, 2, 8)->assertOk()->assertJsonPath('data.steps.0.best_correct', 7)->assertJsonPath('data.steps.0.best_total', 8);

        $this->assertSame(1, DB::table('vocab_deck_steps')->count());
        $this->assertSame($first, DB::table('vocab_deck_steps')->value('completed_at'));
    }

    public function test_bad_scores_and_unknown_steps_are_refused(): void
    {
        $deck = $this->deck(8);
        $this->actingAs($this->learner);

        $this->finish($deck, 'SESSION', 1, 9, 8)->assertStatus(422);
        $this->finish($deck, 'SESSION', 1, 0, 0)->assertStatus(422);
        $this->finish($deck, 'GAME', 1, 1, 1)->assertStatus(422);
        $this->finish($deck, 'SESSION', 1, 9, 9)->assertStatus(422)->assertJsonPath('reason', 'step_total');
        $this->finish($deck, 'SESSION', 2, 1, 1)->assertStatus(422)->assertJsonPath('reason', 'step_unknown');
        $this->assertSame(0, DB::table('vocab_deck_steps')->count());
    }

    public function test_only_published_system_decks_have_steps(): void
    {
        $mine = $this->deck(8, ['owner_user_id' => $this->learner->id]);
        $theirs = $this->deck(8, ['owner_user_id' => User::factory()->create()->id]);
        $draft = $this->deck(8, ['status' => 'DRAFT']);
        $this->actingAs($this->learner);

        foreach ([$mine, $theirs, $draft] as $deck) {
            $this->finish($deck, 'SESSION', 1, 1, 8)->assertStatus(404);
        }
        $this->getJson(self::DECKS."/{$mine->public_id}")->assertOk()->assertJsonMissingPath('data.steps')->assertJsonMissingPath('data.progress');
    }

    public function test_the_roadmap_groups_stages_by_level_with_the_learners_own_progress(): void
    {
        $topic = $this->topic('education');
        $a = $this->deck(15, ['title' => $topic->name_en, 'topic_id' => $topic->id, 'position' => 2]); // no level: FUNDAMENTAL
        $b = $this->deck(8, ['title' => 'First', 'position' => 1, 'ielts_level' => 'FUNDAMENTAL']);
        $c = $this->deck(8, ['title' => 'High', 'ielts_level' => 'ADVANCED']);
        $this->deck(0, ['title' => 'Empty']);
        $this->deck(3, ['title' => 'Draft', 'status' => 'DRAFT']);
        $this->deck(3, ['title' => 'Mine', 'owner_user_id' => $this->learner->id]);
        $this->actingAs($this->admin);
        $this->finish($c, 'SESSION', 1, 8, 8)->assertOk(); // another user's progress stays theirs

        $this->actingAs($this->learner);
        $this->finish($b, 'SESSION', 1, 8, 8)->assertOk();
        $res = $this->getJson(self::MAP)->assertOk()
            ->assertJsonPath('data.current_level', 'FUNDAMENTAL')
            ->assertJsonPath('data.steps_done', 1)->assertJsonPath('data.steps_total', 7)->assertJsonPath('data.percent', 14)
            ->assertJsonPath('data.levels.0', ['level' => 'BASIC', 'steps_done' => 0, 'steps_total' => 0, 'percent' => 0, 'stages' => []])
            ->assertJsonPath('data.levels.1.percent', 20)
            ->assertJsonPath('data.levels.1.stages.0.percent', 50)->assertJsonPath('data.levels.1.stages.0.status', 'IN_PROGRESS')
            ->assertJsonPath('data.levels.1.stages.0.title_vi', null)
            ->assertJsonPath('data.levels.1.stages.1.title_vi', $topic->name_vi)->assertJsonPath('data.levels.1.stages.1.topic', 'education')
            ->assertJsonPath('data.levels.2.percent', 0);
        $this->assertSame([$b->public_id, $a->public_id], array_column($res->json('data.levels.1.stages'), 'id'));
        $this->assertSame([$c->public_id], array_column($res->json('data.levels.2.stages'), 'id'));

        $this->getJson("/api/v1/vocabulary/decks/{$a->public_id}")->assertJsonPath('data.title_vi', $topic->name_vi)->assertJsonPath('data.ielts_level', 'FUNDAMENTAL');
        $this->getJson("/api/v1/vocabulary/decks/{$c->public_id}")->assertJsonPath('data.ielts_level', 'ADVANCED');

        $this->travel(1)->minutes();
        $this->finish($c, 'SESSION', 1, 1, 8)->assertOk();
        $this->getJson(self::MAP)->assertJsonPath('data.current_level', 'ADVANCED'); // practised last
    }

    public function test_without_progress_the_roadmap_opens_on_the_first_level_with_stages(): void
    {
        $this->actingAs($this->learner);
        $this->getJson(self::MAP)->assertOk()->assertJsonPath('data.current_level', 'BASIC')->assertJsonPath('data.percent', 0);
        $this->deck(8, ['ielts_level' => 'ADVANCED']);
        $this->getJson(self::MAP)->assertOk()->assertJsonPath('data.current_level', 'ADVANCED');
    }

    public function test_deck_search_matches_titles_and_treats_wildcards_literally(): void
    {
        foreach (['100% sure', 'snake_case', 'Plain words'] as $title) {
            VocabDeck::factory()->ownedBy($this->learner)->create(['title' => $title]);
        }
        $this->actingAs($this->learner);
        $titles = fn (string $q) => array_column($this->getJson(self::DECKS.'?scope=mine&q='.urlencode($q))->assertOk()->json('data'), 'title');

        $this->assertSame(['Plain words'], $titles('WORD'));
        $this->assertSame(['100% sure'], $titles('%'));
        $this->assertSame(['snake_case'], $titles('_'));
        $this->assertSame([], $titles('\\'));
        $this->assertCount(3, $titles('  '));
    }

    public function test_progress_is_removed_with_the_learner(): void
    {
        $deck = $this->deck(8);
        $this->actingAs($this->learner);
        $this->finish($deck, 'SESSION', 1, 8, 8)->assertOk();
        DB::table('users')->where('id', $this->learner->id)->delete();

        $this->assertSame(0, DB::table('vocab_deck_steps')->count());
    }
}
