<?php

namespace Tests\Feature\Vocabulary;

use App\Models\VocabDeck;
use App\Models\VocabWord;

class AdminVocabularyTest extends VocabularyTestCase
{
    private const WORDS = '/api/v1/admin/vocabulary/words';

    public function test_guest_and_student_are_refused_on_every_admin_route(): void
    {
        $id = str_repeat('A', 26);
        $calls = [['get', '/words'], ['post', '/words'], ['get', "/words/$id"], ['patch', "/words/$id"], ['post', "/words/$id/status"],
            ['get', '/topics'], ['post', '/topics'], ['patch', '/topics/1'], ['delete', '/topics/1'], ['get', '/decks'], ['post', '/decks'],
            ['get', "/decks/$id"], ['patch', "/decks/$id"], ['delete', "/decks/$id"], ['post', "/decks/$id/status"], ['put', "/decks/$id/words/$id"],
            ['delete', "/decks/$id/words/$id"], ['post', '/imports'], ['get', '/export']];
        foreach ($calls as [$m, $p]) {
            $this->{$m.'Json'}('/api/v1/admin/vocabulary'.$p, [])->assertStatus(401);
        }
        $this->actingAs($this->learner);
        foreach ($calls as [$m, $p]) {
            $this->{$m.'Json'}('/api/v1/admin/vocabulary'.$p, [])->assertStatus(403);
        }
    }

    public function test_create_word_as_draft_with_senses_topics_and_audit(): void
    {
        $this->actingAs($this->admin);
        $res = $this->postJson(self::WORDS, $this->validWordBody())->assertStatus(201)
            ->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.headword', 'Sustainable')->assertJsonPath('data.topics.0.slug', 'education')
            ->assertJsonPath('data.senses.0.synonyms.1', 'lasting')->assertJsonPath('data.band_min', 6.5);
        $word = VocabWord::query()->firstOrFail();
        $this->assertSame('sustainable', $word->headword_key);
        $this->assertSame($this->admin->id, $word->created_by);
        $this->assertSame($word->id, $this->audit('vocab_word.created')->subject_id);
        $this->assertSame($res->json('data.id'), $word->public_id);

        // DRAFT is invisible to learners.
        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/words')->assertJsonCount(0, 'data');
    }

    public function test_create_validation(): void
    {
        $this->actingAs($this->admin);
        $this->postJson(self::WORDS, [])->assertStatus(422)->assertJsonValidationErrors(['headword', 'pos', 'source', 'licence']);
        foreach ([['cefr' => 'D1'], ['band_min' => 9.5], ['band_min' => 6.3], ['band_min' => 7, 'band_max' => 6], ['topics' => ['nope']],
            ['pos' => 'Noun!'], ['senses' => [['definition_en' => 'x']]], ['senses' => [['meaning_vi' => '']]], ['headword' => str_repeat('a', 121)]] as $bad) {
            $this->postJson(self::WORDS, $this->validWordBody($bad))->assertStatus(422);
        }
        $this->assertSame(0, VocabWord::query()->count());
    }

    public function test_duplicate_headword_and_pos_is_409_with_existing_id(): void
    {
        $this->actingAs($this->admin);
        $id = $this->postJson(self::WORDS, $this->validWordBody())->json('data.id');
        $this->postJson(self::WORDS, $this->validWordBody(['headword' => ' SUSTAINABLE ']))->assertStatus(409)
            ->assertJson(['reason' => 'duplicate_word', 'data' => ['id' => $id]]);
        $this->postJson(self::WORDS, $this->validWordBody(['pos' => 'noun']))->assertStatus(201);
    }

    public function test_update_replaces_senses_and_topics_and_audits(): void
    {
        $this->topic('health');
        $this->actingAs($this->admin);
        $id = $this->postJson(self::WORDS, $this->validWordBody())->json('data.id');
        $this->patchJson(self::WORDS."/$id", ['cefr' => 'B2', 'topics' => ['health'], 'senses' => [
            ['definition_en' => 'd1', 'meaning_vi' => 'm1'], ['definition_en' => 'd2', 'meaning_vi' => 'm2', 'example_en' => 'e2']]])
            ->assertOk()->assertJsonPath('data.cefr', 'B2')->assertJsonCount(2, 'data.senses')->assertJsonPath('data.topics.0.slug', 'health')
            ->assertJsonPath('data.senses.1.position', 2);
        $row = $this->audit('vocab_word.updated');
        $this->assertSame('C1', $row->before['cefr']);
        $this->assertSame('B2', $row->after['cefr']);

        $this->patchJson(self::WORDS."/$id", ['headword' => 'Sustainably'])->assertOk()->assertJsonPath('data.headword', 'Sustainably');
        $this->assertSame('sustainably', VocabWord::query()->first()->headword_key);
        $this->getJson(self::WORDS.'/'.str_repeat('B', 26))->assertStatus(404);
    }

    public function test_status_workflow_and_publish_validation(): void
    {
        $this->actingAs($this->admin);
        $id = $this->postJson(self::WORDS, ['headword' => 'bare', 'pos' => 'noun', 'source' => 's', 'licence' => 'l'])->json('data.id');
        $status = fn (string $to) => $this->postJson(self::WORDS."/$id/status", ['status' => $to]);

        $status('BOGUS')->assertStatus(422);
        $status('PUBLISHED')->assertStatus(409)->assertJson(['reason' => 'invalid_transition']); // DRAFT -> PUBLISHED is not allowed
        $status('IN_REVIEW')->assertOk()->assertJsonPath('data.status', 'IN_REVIEW');
        $status('PUBLISHED')->assertStatus(422)->assertJson(['reason' => 'word_not_publishable'])->assertJsonValidationErrors(['senses', 'topics']);
        $this->assertSame('IN_REVIEW', VocabWord::query()->first()->status->value);

        // A sense without example still fails; with example and topic it publishes.
        $this->topic();
        $this->patchJson(self::WORDS."/$id", ['topics' => ['education'], 'senses' => [['definition_en' => 'd', 'meaning_vi' => 'm']]])->assertOk();
        $status('PUBLISHED')->assertStatus(422)->assertJsonPath('errors.senses.0', 'At least one example sentence is required to publish.');
        $this->patchJson(self::WORDS."/$id", ['senses' => [['definition_en' => 'd', 'meaning_vi' => 'm', 'example_en' => 'An example.']]])->assertOk();
        $status('PUBLISHED')->assertOk()->assertJsonPath('data.status', 'PUBLISHED')->assertJsonStructure(['data' => ['reviewed_at']]);
        $word = VocabWord::query()->first();
        $this->assertSame($this->admin->id, $word->reviewed_by);
        $this->assertSame('PUBLISHED', $this->audit('vocab_word.status_changed')->after['status']);

        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/words')->assertJsonCount(1, 'data');
        // A published word cannot be edited into an unpublishable state.
        $this->actingAs($this->admin)->patchJson(self::WORDS."/$id", ['senses' => []])->assertStatus(422);
        $this->patchJson(self::WORDS."/$id", ['topics' => []])->assertStatus(422);
        $this->assertCount(1, $word->fresh()->senses);

        $status('ARCHIVED')->assertOk();
        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/words')->assertJsonCount(0, 'data');
        $this->actingAs($this->admin);
        $status('PUBLISHED')->assertStatus(409);
        $status('DRAFT')->assertOk()->assertJsonPath('data.status', 'DRAFT');
    }

    public function test_list_filters(): void
    {
        $this->word('alpha');
        $this->word('beta', 'DRAFT', ['cefr' => 'C1']);
        $this->actingAs($this->admin);
        $this->getJson(self::WORDS)->assertOk()->assertJsonCount(2, 'data')->assertJsonStructure(['meta', 'links']);
        $this->getJson(self::WORDS.'?status=DRAFT')->assertJsonCount(1, 'data')->assertJsonPath('data.0.headword', 'beta');
        $this->getJson(self::WORDS.'?q=alp')->assertJsonCount(1, 'data');
        $this->getJson(self::WORDS.'?cefr=C1&topic=education')->assertJsonCount(1, 'data');
        $this->getJson(self::WORDS.'?status=NOPE')->assertStatus(422);
    }

    public function test_topics_crud(): void
    {
        $this->actingAs($this->admin);
        $id = $this->postJson('/api/v1/admin/vocabulary/topics', ['slug' => 'law', 'name_en' => 'Law', 'name_vi' => 'Luat'])->assertStatus(201)->json('data.id');
        $this->postJson('/api/v1/admin/vocabulary/topics', ['slug' => 'law', 'name_en' => 'x', 'name_vi' => 'y'])->assertStatus(422)->assertJsonValidationErrors('slug');
        $this->postJson('/api/v1/admin/vocabulary/topics', ['slug' => 'Bad Slug', 'name_en' => 'x', 'name_vi' => 'y'])->assertStatus(422);
        $this->patchJson("/api/v1/admin/vocabulary/topics/$id", ['name_vi' => 'Phap luat', 'slug' => 'law'])->assertOk()->assertJsonPath('data.name_vi', 'Phap luat');
        $this->getJson('/api/v1/admin/vocabulary/topics')->assertOk()->assertJsonPath('data.0.slug', 'law');
        $this->audit('vocab_topic.created');
        $this->audit('vocab_topic.updated');

        $used = $this->topic('education');
        $this->word('alpha');
        $this->deleteJson("/api/v1/admin/vocabulary/topics/{$used->id}")->assertStatus(409)->assertJson(['reason' => 'topic_in_use']);
        $this->deleteJson("/api/v1/admin/vocabulary/topics/$id")->assertStatus(204);
        $this->audit('vocab_topic.deleted');
        $this->deleteJson("/api/v1/admin/vocabulary/topics/$id")->assertStatus(404);
    }

    public function test_system_deck_crud_membership_and_publish(): void
    {
        $w = $this->word('alpha');
        $this->actingAs($this->admin);
        $base = '/api/v1/admin/vocabulary/decks';
        $this->postJson($base, [])->assertStatus(422)->assertJsonValidationErrors('title');
        $this->postJson($base, ['title' => 'T', 'topic' => 'nope'])->assertStatus(422);
        $id = $this->postJson($base, ['title' => 'Education core', 'topic' => 'education', 'level' => 'B2'])->assertStatus(201)
            ->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.topic', 'education')->json('data.id');
        $this->assertNull(VocabDeck::query()->first()->owner_user_id);

        $this->putJson("$base/$id/words/{$w->public_id}")->assertStatus(204);
        $this->putJson("$base/$id/words/{$w->public_id}")->assertStatus(204);
        $this->putJson("$base/$id/words/".str_repeat('C', 26))->assertStatus(404);
        $this->getJson("$base/$id")->assertJsonPath('data.words_count', 1)->assertJsonPath('data.words.0.headword', 'alpha');

        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/decks')->assertJsonCount(0, 'data');
        $this->actingAs($this->admin)->postJson("$base/$id/status", ['status' => 'PUBLISHED'])->assertOk()->assertJsonPath('data.status', 'PUBLISHED');
        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/decks')->assertJsonCount(1, 'data')->assertJsonPath('data.0.word_count', 1);

        $this->actingAs($this->admin);
        $this->patchJson("$base/$id", ['title' => 'Renamed', 'status' => 'ARCHIVED'])->assertOk()->assertJsonPath('data.title', 'Renamed')->assertJsonPath('data.status', 'PUBLISHED');
        $this->postJson("$base/$id/status", ['status' => 'NOPE'])->assertStatus(422);
        $this->deleteJson("$base/$id/words/{$w->public_id}")->assertStatus(204);
        $this->getJson("$base/$id")->assertJsonPath('data.words_count', 0);
        $this->deleteJson("$base/$id")->assertStatus(204);
        $this->getJson("$base/$id")->assertStatus(404);
        foreach (['vocab_deck.created', 'vocab_deck.updated', 'vocab_deck.status_changed', 'vocab_deck.word_added', 'vocab_deck.word_removed', 'vocab_deck.deleted'] as $a) {
            $this->audit($a);
        }
    }

    public function test_admin_cannot_reach_a_learners_deck_through_admin_routes(): void
    {
        $mine = VocabDeck::factory()->ownedBy($this->learner)->create();
        $this->actingAs($this->admin)->getJson('/api/v1/admin/vocabulary/decks/'.$mine->public_id)->assertStatus(404);
        $this->deleteJson('/api/v1/admin/vocabulary/decks/'.$mine->public_id)->assertStatus(404);
    }
}
