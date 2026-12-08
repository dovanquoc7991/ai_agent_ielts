<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\UserWord;

class StudentWordBankTest extends VocabularyTestCase
{
    public function test_guest_and_not_onboarded_are_refused(): void
    {
        $this->getJson('/api/v1/vocabulary/words')->assertStatus(401);
        $this->actingAs(User::factory()->notOnboarded()->create());
        $this->getJson('/api/v1/vocabulary/words')->assertStatus(403);
    }

    public function test_lists_only_published_words_with_saved_flag_and_private_cache_header(): void
    {
        $pub = $this->word('curriculum');
        $this->word('draftword', 'DRAFT');
        $this->word('oldword', 'ARCHIVED');
        $saved = UserWord::factory()->create(['user_id' => $this->learner->id, 'word_id' => $pub->id, 'term' => 'curriculum', 'term_key' => 'curriculum', 'pos' => 'noun']);
        UserWord::factory()->create(['user_id' => User::factory()->create()->id, 'word_id' => $pub->id, 'term' => 'curriculum', 'term_key' => 'curriculum', 'pos' => 'noun']);

        $res = $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/words')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.headword', 'curriculum')
            ->assertJsonPath('data.0.saved', true)->assertJsonPath('data.0.user_word_id', $saved->public_id)
            ->assertJsonPath('data.0.topics.0.slug', 'education')->assertJsonStructure(['links', 'meta']);
        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));

        $other = User::factory()->create();
        $this->actingAs($other)->getJson('/api/v1/vocabulary/words')->assertJsonPath('data.0.saved', false)->assertJsonPath('data.0.user_word_id', null);
    }

    public function test_search_and_filters(): void
    {
        $this->word('curriculum');
        $this->word('sustain', 'PUBLISHED', ['cefr' => 'C1']);
        $this->word('urban', 'PUBLISHED', ['pos' => 'adjective']);
        $this->actingAs($this->learner);

        $this->getJson('/api/v1/vocabulary/words?q=sus')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/vocabulary/words?q=ricul')->assertJsonCount(1, 'data')->assertJsonPath('data.0.headword', 'curriculum');
        $this->getJson('/api/v1/vocabulary/words?q=%25')->assertOk()->assertJsonCount(3, 'data'); // wildcards are removed, not interpreted
        $this->getJson('/api/v1/vocabulary/words?cefr=C1')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/vocabulary/words?pos=adjective')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/vocabulary/words?topic=education')->assertJsonCount(3, 'data');
        $this->getJson('/api/v1/vocabulary/words?topic=nothing')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/vocabulary/words?per_page=1')->assertJsonCount(1, 'data')->assertJsonPath('meta.total', 3);
        $this->getJson('/api/v1/vocabulary/words?cefr=Z9')->assertStatus(422);
        $this->getJson('/api/v1/vocabulary/words?per_page=999')->assertStatus(422);
    }

    public function test_detail_shows_senses_and_hides_unpublished(): void
    {
        $w = $this->word('curriculum');
        $w->senses()->first()->update(['collocations' => ['core curriculum'], 'synonyms' => ['syllabus'], 'antonyms' => []]);
        $draft = $this->word('secret', 'DRAFT');
        $this->actingAs($this->learner);

        $this->getJson('/api/v1/vocabulary/words/'.$w->public_id)->assertOk()
            ->assertJsonPath('data.senses.0.collocations.0', 'core curriculum')->assertJsonPath('data.senses.0.synonyms.0', 'syllabus')
            ->assertJsonStructure(['data' => ['senses' => [['definition_en', 'meaning_vi', 'example_en']], 'usage_note_en', 'word_family']]);
        $this->getJson('/api/v1/vocabulary/words/'.$draft->public_id)->assertStatus(404);
        $this->getJson('/api/v1/vocabulary/words/'.str_repeat('A', 26))->assertStatus(404);
    }

    public function test_topics_count_only_published_words(): void
    {
        $this->word('a');
        $this->word('b', 'DRAFT');
        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/topics')->assertOk()
            ->assertJsonPath('data.0.slug', 'education')->assertJsonPath('data.0.words_count', 1);
    }
}
