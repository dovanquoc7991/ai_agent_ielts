<?php

namespace Tests\Feature\Vocabulary;

use App\Models\VocabularyUserState;

class StudentVocabularyTest extends VocabularyTestCase
{
    public function test_topics_lists_distinct_published_topics_for_any_user(): void
    {
        $this->makeVocabulary(['term' => 'a', 'topic' => 'Health']);
        $this->makeVocabulary(['term' => 'b', 'topic' => 'Environment']);
        $this->makeVocabulary(['term' => 'c', 'topic' => 'Health']);
        $this->makeVocabulary(['term' => 'd', 'topic' => 'Secret', 'status' => 'draft']);
        $this->makeVocabulary(['term' => 'e', 'topic' => null]);

        $this->actingAsUser($this->makeUser())
            ->getJson('/api/vocabularies/topics')
            ->assertOk()
            ->assertExactJson(['Environment', 'Health']);
    }

    public function test_student_list_hides_drafts_and_includes_progress_flags(): void
    {
        $user = $this->makeUser();
        $apple = $this->makeVocabulary(['term' => 'apple', 'topic' => 'Food', 'level' => 'A1'], ['I eat an apple.']);
        $this->makeVocabulary(['term' => 'banana', 'topic' => 'Food', 'level' => 'A2']);
        $this->makeVocabulary(['term' => 'cherry', 'status' => 'draft']);

        VocabularyUserState::create([
            'user_id' => $user->id,
            'vocabulary_id' => $apple->id,
            'is_learned' => true,
            'is_favorite' => true,
        ]);
        // Another user's state must not leak.
        VocabularyUserState::create([
            'user_id' => $this->makeUser()->id,
            'vocabulary_id' => $apple->id + 1,
            'is_learned' => true,
        ]);

        $this->actingAsUser($user)->getJson('/api/vocabularies')
            ->assertOk()
            ->assertJsonPath('total', 2)
            ->assertJsonPath('per_page', 12)
            ->assertJsonPath('data.0.term', 'apple')
            ->assertJsonPath('data.0.examples_count', 1)
            ->assertJsonPath('data.0.is_learned', true)
            ->assertJsonPath('data.0.is_favorite', true)
            ->assertJsonPath('data.1.term', 'banana')
            ->assertJsonPath('data.1.is_learned', false)
            ->assertJsonPath('data.1.is_favorite', false);

        $this->getJson('/api/vocabularies?progress=learned')->assertJsonPath('total', 1)->assertJsonPath('data.0.term', 'apple');
        $this->getJson('/api/vocabularies?progress=favorite')->assertJsonPath('total', 1);
        $this->getJson('/api/vocabularies?progress=new')->assertJsonPath('total', 1)->assertJsonPath('data.0.term', 'banana');
        $this->getJson('/api/vocabularies?level=A2')->assertJsonPath('data.0.term', 'banana');
        $this->getJson('/api/vocabularies?search=ban')->assertJsonPath('total', 1);
        $this->getJson('/api/vocabularies?topic=Food&per_page=1')->assertJsonPath('total', 2)->assertJsonPath('last_page', 2);
        $this->getJson('/api/vocabularies?per_page=1000')->assertJsonPath('per_page', 60);
        $this->getJson('/api/vocabularies?progress=bogus')->assertStatus(422);
    }

    public function test_detail_returns_published_only_with_prev_and_next(): void
    {
        $user = $this->makeUser();
        $b = $this->makeVocabulary(['term' => 'bravo'], ['Bravo one.', 'Bravo two.']);
        $a = $this->makeVocabulary(['term' => 'alpha']);
        $draft = $this->makeVocabulary(['term' => 'bz-draft', 'status' => 'draft']);
        $c = $this->makeVocabulary(['term' => 'charlie']);

        $this->actingAsUser($user)->getJson("/api/vocabularies/{$b->id}")
            ->assertOk()
            ->assertJsonPath('term', 'bravo')
            ->assertJsonPath('prev_id', $a->id)
            ->assertJsonPath('next_id', $c->id)
            ->assertJsonPath('is_learned', false)
            ->assertJsonPath('is_favorite', false)
            ->assertJsonCount(2, 'examples')
            ->assertJsonPath('examples.0.is_favorite', false);

        $this->getJson("/api/vocabularies/{$a->id}")->assertJsonPath('prev_id', null)->assertJsonPath('next_id', $b->id);
        $this->getJson("/api/vocabularies/{$c->id}")->assertJsonPath('prev_id', $b->id)->assertJsonPath('next_id', null);
        $this->getJson("/api/vocabularies/{$draft->id}")->assertNotFound();
        $this->getJson('/api/vocabularies/999999')->assertNotFound();
    }

    public function test_state_toggle_upserts_user_state(): void
    {
        $user = $this->makeUser();
        $vocabulary = $this->makeVocabulary(['term' => 'novel']);
        $draft = $this->makeVocabulary(['term' => 'hidden', 'status' => 'draft']);

        $this->actingAsUser($user)->putJson("/api/vocabularies/{$vocabulary->id}/state", ['is_learned' => true])
            ->assertOk()
            ->assertExactJson(['is_learned' => true, 'is_favorite' => false]);

        $state = VocabularyUserState::where('user_id', $user->id)->where('vocabulary_id', $vocabulary->id)->first();
        $this->assertNotNull($state->learned_at);

        $this->putJson("/api/vocabularies/{$vocabulary->id}/state", ['is_favorite' => true])
            ->assertExactJson(['is_learned' => true, 'is_favorite' => true]);

        $this->putJson("/api/vocabularies/{$vocabulary->id}/state", ['is_learned' => false])
            ->assertExactJson(['is_learned' => false, 'is_favorite' => true]);

        $this->assertSame(1, VocabularyUserState::count());
        $this->assertNull($state->fresh()->learned_at);

        $this->getJson("/api/vocabularies/{$vocabulary->id}")
            ->assertJsonPath('is_learned', false)
            ->assertJsonPath('is_favorite', true);

        $this->putJson("/api/vocabularies/{$vocabulary->id}/state", ['is_learned' => 'maybe'])->assertStatus(422);
        $this->putJson("/api/vocabularies/{$draft->id}/state", ['is_learned' => true])->assertNotFound();
    }

    public function test_example_favorite_toggle(): void
    {
        $user = $this->makeUser();
        $vocabulary = $this->makeVocabulary(['term' => 'robust'], ['A robust system.', 'A robust economy.']);
        $draft = $this->makeVocabulary(['term' => 'secret', 'status' => 'draft'], ['Hidden example.']);
        $example = $vocabulary->examples()->first();

        $this->actingAsUser($user)->putJson("/api/vocabularies/examples/{$example->id}/favorite", ['is_favorite' => true])
            ->assertOk()
            ->assertExactJson(['is_favorite' => true]);

        // Idempotent.
        $this->putJson("/api/vocabularies/examples/{$example->id}/favorite", ['is_favorite' => true])->assertOk();
        $this->assertDatabaseCount('vocabulary_example_favorites', 1);

        $this->getJson("/api/vocabularies/{$vocabulary->id}")
            ->assertJsonPath('examples.0.is_favorite', true)
            ->assertJsonPath('examples.1.is_favorite', false);

        // Another user does not see it as favourite.
        $this->actingAsUser($this->makeUser())->getJson("/api/vocabularies/{$vocabulary->id}")
            ->assertJsonPath('examples.0.is_favorite', false);

        $this->actingAsUser($user)->putJson("/api/vocabularies/examples/{$example->id}/favorite", ['is_favorite' => false])
            ->assertExactJson(['is_favorite' => false]);
        $this->assertDatabaseCount('vocabulary_example_favorites', 0);

        $this->putJson("/api/vocabularies/examples/{$example->id}/favorite", [])->assertStatus(422);
        $this->putJson('/api/vocabularies/examples/' . $draft->examples()->first()->id . '/favorite', ['is_favorite' => true])
            ->assertNotFound();
    }
}
