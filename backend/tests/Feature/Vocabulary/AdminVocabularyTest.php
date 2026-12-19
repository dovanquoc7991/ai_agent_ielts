<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Vocabulary\TopicWordService;

/** Admin side of the IELTS vocabulary: fixed topics, words one by one and a whole topic as JSON. */
class AdminVocabularyTest extends VocabularyTestCase
{
    private const URL = '/api/v1/admin/vocabulary';

    private function body(array $over = []): array
    {
        return $over + ['level' => 'Basic', 'word' => 'school', 'part_of_speech' => 'noun', 'ipa_uk' => '/skuːl/', 'vietnamese_meaning' => 'trường học',
            'english_definition' => 'a place to learn', 'examples' => ['I walk to school.', 'The school is big.']];
    }

    private function row(string $word, array $over = []): array
    {
        return array_diff_key($this->body($over + ['word' => $word]), ['level' => 1]);
    }

    private function addWord(string $word, string $level = 'Basic', string $topic = 'education'): string
    {
        return $this->actingAs($this->admin)->postJson(self::URL."/topics/{$topic}/words", $this->body(['word' => $word, 'level' => $level]))->assertCreated()->json('data.id');
    }

    private function topicJson(string $slug = 'education'): array
    {
        return $this->actingAs($this->admin)->getJson(self::URL."/topics/{$slug}")->assertOk()->json('data');
    }

    private function save(array $levels, array $over = [], string $slug = 'education')
    {
        return $this->actingAs($this->admin)->putJson(self::URL."/topics/{$slug}", $over + ['dry_run' => false, 'revision' => $this->topicJson($slug)['revision'], 'levels' => $levels]);
    }

    /** @return list<string> */
    private function words(int $level = 0, string $slug = 'education'): array
    {
        return array_column($this->topicJson($slug)['levels'][$level]['words'], 'word');
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->topic('education');
    }

    public function test_guest_and_student_are_refused_and_a_topic_is_deleted_only_when_unused(): void
    {
        $id = str_repeat('A', 26);
        $calls = [['get', '/topics'], ['get', '/topics/education'], ['put', '/topics/education'], ['post', '/topics'], ['patch', '/topics/education'], ['delete', '/topics/education'], ['post', '/topics/education/words'], ['post', '/topics/education/words/bulk'], ['post', '/ai/topics/draft'], ['post', '/ai/words/draft'], ['put', "/words/$id"], ['delete', "/words/$id"]];
        foreach ($calls as [$m, $p]) {
            $this->{$m.'Json'}(self::URL.$p)->assertStatus(401);
        }
        $this->actingAs($this->learner);
        foreach ($calls as [$m, $p]) {
            $this->{$m.'Json'}(self::URL.$p)->assertStatus(403);
        }
        $this->actingAs($this->admin);
        $this->assertSame(1, VocabTopic::query()->count());
        // A topic that no station uses can be deleted; one with decks cannot (409 topic_in_use, see AdminVocabularyPackTest).
        $this->addWord('school', 'Basic', 'education');
        $this->deleteJson(self::URL.'/topics/education')->assertStatus(409)->assertJsonPath('reason', 'topic_in_use');
        $this->topic('unused');
        $this->deleteJson(self::URL.'/topics/unused')->assertNoContent();
        $this->assertSame(1, VocabTopic::query()->count());
    }

    public function test_a_word_is_added_to_its_level_and_is_live_at_once(): void
    {
        $id = $this->addWord('school');
        $this->audit('vocab_word.created');
        $topic = $this->topicJson();
        $this->assertSame(['id', 'word', 'part_of_speech', 'ipa_uk', 'vietnamese_meaning', 'english_definition', 'examples'], array_keys($topic['levels'][0]['words'][0]));
        $this->assertSame([['Basic', '3.0–4.5'], ['Fundamental', '5.0–6.0'], ['Advanced', '6.5–8.0']], array_map(fn ($l) => [$l['name'], $l['band_range']], $topic['levels']));
        $this->getJson(self::URL.'/topics')->assertOk()->assertJsonPath('data.0.words_count', 1)->assertJsonPath('data.0.levels.0.words_count', 1);

        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/roadmap')->assertJsonPath('data.levels.0.stages.0.word_count', 1);
        $this->getJson("/api/v1/vocabulary/words/{$id}")->assertOk()->assertJsonPath('data.senses.0.example_en', 'I walk to school.');
    }

    public function test_word_validation_and_duplicates(): void
    {
        $this->topic('work');
        $this->addWord('school');
        $url = self::URL.'/topics/work/words';
        $this->postJson($url, [])->assertStatus(422)->assertJsonValidationErrors(['level', 'word', 'part_of_speech', 'vietnamese_meaning', 'english_definition', 'examples']);
        foreach ([['level' => 'Hard'], ['word' => '!!'], ['word' => ['x']], ['part_of_speech' => 'no un1'], ['examples' => []], ['examples' => ['', ' ']], ['examples' => [str_repeat('a', 301)]], ['examples' => [['x']]]] as $bad) {
            $this->postJson($url, $this->body($bad + ['word' => 'job']))->assertStatus(422);
        }
        $this->postJson($url, $this->body(['word' => ' SCHOOL ']))->assertStatus(422)->assertJsonPath('reason', 'duplicate_word')->assertJsonValidationErrors('word');
        $this->postJson($url, $this->body(['part_of_speech' => 'noun/verb']))->assertCreated(); // another part of speech is another word
        $this->postJson(self::URL.'/topics/nope/words', $this->body())->assertNotFound();
    }

    public function test_a_word_is_changed_and_moved_to_another_level(): void
    {
        $id = $this->addWord('school');
        $this->addWord('pupil');
        $saved = UserWord::factory()->create(['user_id' => $this->learner->id, 'word_id' => VocabWord::query()->where('public_id', $id)->value('id'), 'term' => 'school', 'term_key' => 'school', 'pos' => 'noun']);
        $this->putJson(self::URL."/words/{$id}", $this->body(['word' => 'College', 'level' => 'Advanced', 'examples' => ['<b>New</b>  college.']]))
            ->assertOk()->assertJsonPath('data.id', $id)->assertJsonPath('data.examples', ['New college.']);
        $this->assertSame(['pupil'], $this->words(0));
        $this->assertSame(['College'], $this->words(2));
        $this->assertSame('8.0', VocabWord::query()->where('public_id', $id)->value('band_max'));
        $this->assertSame(['College', 'college'], [$saved->fresh()->term, $saved->fresh()->term_key]);
        $this->assertSame('school', $this->audit('vocab_word.updated')->before['word']);
        $this->putJson(self::URL."/words/{$id}", $this->body(['word' => 'pupil']))->assertStatus(422)->assertJsonPath('reason', 'duplicate_word');
    }

    public function test_a_deleted_word_stays_with_the_learners_who_saved_it_and_links_again_when_it_comes_back(): void
    {
        $id = $this->addWord('school');
        $this->actingAs($this->learner)->postJson('/api/v1/vocabulary/my-words', ['word_id' => $id])->assertCreated();
        $this->actingAs($this->admin)->deleteJson(self::URL."/words/{$id}")->assertNoContent();
        $this->audit('vocab_word.deleted');
        $this->assertSame(0, VocabWord::query()->count());
        $mine = fn () => $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/my-words')->assertOk()->assertJsonCount(1, 'data');
        $mine()->assertJsonPath('data.0.kind', 'custom')->assertJsonPath('data.0.meaning', 'trường học')->assertJsonPath('data.0.example', 'I walk to school.');

        $this->addWord('school', 'Advanced');
        $mine()->assertJsonPath('data.0.kind', 'bank');
        $this->actingAs($this->admin)->deleteJson(self::URL."/words/{$id}")->assertNotFound();
    }

    public function test_json_replaces_the_given_levels_only(): void
    {
        $a = $this->addWord('school');
        $this->addWord('pupil');
        $this->addWord('thesis', 'Advanced');
        $levels = [['name' => 'Basic', 'words' => [
            $this->row('teacher'),                                   // new
            ['id' => $a, 'topic' => 'ignored'] + $this->row('college'), // renamed by id, moved to second place
        ]]];
        $this->save($levels, ['dry_run' => true])->assertOk()->assertExactJson(['data' => ['added' => ['teacher'], 'updated' => ['college'], 'deleted' => ['pupil'], 'unchanged' => 0]]);
        $this->assertSame(['school', 'pupil'], $this->words(0));

        $this->save($levels)->assertOk();
        $this->assertSame(['teacher', 'college'], $this->words(0));
        $this->assertSame(['thesis'], $this->words(2));
        $this->assertSame($a, $this->topicJson()['levels'][0]['words'][1]['id']);
        $this->assertSame(['pupil'], $this->audit('vocab_topic.words_replaced')->after['deleted']);

        // Saving what was read changes nothing.
        $this->save($this->topicJson()['levels'])->assertJson(['data' => ['added' => [], 'updated' => [], 'deleted' => [], 'unchanged' => 3]]);
    }

    public function test_json_can_swap_names_move_levels_and_reorder(): void
    {
        $a = $this->addWord('alpha');
        $b = $this->addWord('beta');
        $this->addWord('gamma', 'Advanced');
        $this->save([['name' => 'Basic', 'words' => [$this->row('gamma'), ['id' => $a] + $this->row('beta'), ['id' => $b] + $this->row('alpha')]], ['name' => 'Advanced', 'words' => []]])
            ->assertOk()->assertJsonPath('data.deleted', [])->assertJsonPath('data.added', []);
        $this->assertSame(['gamma', 'beta', 'alpha'], $this->words(0));
        $this->assertSame([], $this->words(2));
        $this->assertSame($a, $this->topicJson()['levels'][0]['words'][1]['id']);
        $this->assertSame(3, VocabWord::query()->count());
        $this->assertSame(0, VocabWord::query()->where('headword_key', 'like', '~%')->count());
    }

    public function test_json_can_give_a_word_the_spelling_of_another_one_with_a_new_part_of_speech(): void
    {
        $a = $this->addWord('study');
        $b = $this->addWord('work');
        $this->save([['name' => 'Basic', 'words' => [['id' => $a] + $this->row('work', ['part_of_speech' => 'verb']), ['id' => $b] + $this->row('work')]]])
            ->assertOk()->assertJsonPath('data.updated', ['work'])->assertJsonPath('data.topic.levels.0.words.0.part_of_speech', 'verb');
    }

    public function test_saved_copies_follow_a_rename_unless_the_learner_already_has_that_word(): void
    {
        $a = $this->addWord('alpha');
        $b = $this->addWord('beta');
        $id = fn (string $publicId) => VocabWord::query()->where('public_id', $publicId)->value('id');
        $copy = fn (string $term, ?int $wordId, $user) => UserWord::factory()->create(['user_id' => $user->id, 'word_id' => $wordId, 'term' => $term, 'term_key' => $term, 'pos' => 'noun']);
        $both = [$copy('alpha', $id($a), $this->learner), $copy('beta', $id($b), $this->learner)];
        $other = User::factory()->create();
        $custom = [$copy('beta', null, $other), $copy('alpha', $id($a), $other)];
        $this->save([['name' => 'Basic', 'words' => [['id' => $a] + $this->row('beta'), ['id' => $b] + $this->row('alpha')]]])->assertOk();

        $this->assertSame([['beta', $id($a)], ['alpha', $id($b)]], array_map(fn ($c) => [$c->fresh()->term_key, $c->fresh()->word_id], $both));
        // Their own "beta" is in the way: the copy of "alpha" becomes their own word, with the meaning it had.
        $this->assertSame([['beta', null], ['alpha', null]], array_map(fn ($c) => [$c->fresh()->term_key, $c->fresh()->word_id], $custom));
        $this->assertSame('trường học', $custom[1]->fresh()->meaning);
    }

    public function test_a_deleted_word_stays_in_the_decks_of_learners_who_saved_it_and_their_edits_survive(): void
    {
        $id = $this->addWord('school');
        $this->actingAs($this->learner)->postJson('/api/v1/vocabulary/my-words', ['word_id' => $id])->assertCreated();
        $copy = UserWord::query()->sole();
        $deck = VocabDeck::factory()->ownedBy($this->learner)->create();
        $deck->deckWords()->create(['word_id' => $copy->word_id, 'position' => 1]);
        $this->actingAs($this->admin)->deleteJson(self::URL."/words/{$id}")->assertNoContent();
        $this->assertSame([null, $copy->id], [$deck->deckWords()->sole()->word_id, $deck->deckWords()->sole()->user_word_id]);

        $copy->fresh()->update(['meaning' => 'của tôi']);
        $this->addWord('school');
        $this->assertSame([null, 'của tôi'], [$copy->fresh()->word_id, $copy->fresh()->meaning]);
    }

    public function test_json_errors_name_the_row_and_change_nothing(): void
    {
        $this->topic('work');
        $this->addWord('career', 'Basic', 'work');
        $this->addWord('school');
        $this->addWord('thesis', 'Advanced');
        $basic = fn (array $words) => [['name' => 'Basic', 'words' => $words]];
        $this->save($basic([$this->row('pupil'), $this->row('class', ['examples' => []])]))->assertStatus(422)->assertJsonValidationErrors('levels.0.words.1.examples');
        $this->save($basic([$this->row('pupil'), $this->row('Pupil')]))->assertJsonPath('reason', 'duplicate_word')->assertJsonValidationErrors('levels.0.words.1.word');
        $this->save($basic([$this->row('career')]))->assertJsonPath('reason', 'duplicate_word')->assertJsonValidationErrors('levels.0.words.0.word');
        $this->save($basic([$this->row('cafe'), $this->row('café')]), ['dry_run' => true])->assertStatus(422)->assertJsonValidationErrors('levels.0.words.1.word');
        $this->save($basic([$this->row('çareer')]), ['dry_run' => true])->assertStatus(422)->assertJsonValidationErrors('levels.0.words.0.word');
        $id = $this->topicJson()['levels'][0]['words'][0]['id'];
        $this->save($basic([['id' => $id] + $this->row('thesis')]))->assertJsonPath('reason', 'duplicate_word');
        $this->save($basic([['id' => $id] + $this->row('one'), ['id' => $id] + $this->row('two')]))->assertJsonPath('reason', 'duplicate_word');
        $this->save($basic([]), ['id' => 'work'])->assertStatus(422)->assertJsonValidationErrors('id');
        $this->save([['name' => 'Hard', 'words' => []]])->assertStatus(422);
        $this->save([['name' => 'Basic', 'words' => []], ['name' => 'Basic', 'words' => []]])->assertStatus(422);
        $this->save([])->assertStatus(422);
        $this->save($basic(['x']))->assertStatus(422);
        $this->save($basic([]), ['revision' => 'old'])->assertStatus(409)->assertJsonPath('reason', 'stale');
        $this->assertSame(['school'], $this->words(0));
        $this->assertSame(['career'], $this->words(0, 'work'));
    }

    public function test_a_deck_of_a_learner_keeps_its_words_when_a_word_moves(): void
    {
        $id = $this->addWord('school');
        $word = VocabWord::query()->where('public_id', $id)->firstOrFail();
        $deck = VocabDeck::factory()->ownedBy($this->learner)->create();
        $deck->deckWords()->create(['word_id' => $word->id, 'position' => 1]);
        $this->actingAs($this->admin)->putJson(self::URL."/words/{$id}", $this->body(['level' => 'Advanced']))->assertOk();
        $this->assertSame(1, $deck->deckWords()->count());
        $this->assertSame(TopicWordService::FIELDS, array_slice(array_keys(app(TopicWordService::class)->present($word->fresh()->load('senses'))), 1));
    }
}
