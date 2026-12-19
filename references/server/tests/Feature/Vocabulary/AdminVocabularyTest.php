<?php

namespace Tests\Feature\Vocabulary;

use App\Models\Vocabulary;
use App\Models\VocabularyExample;

class AdminVocabularyTest extends VocabularyTestCase
{
    public function test_admin_can_create_vocabulary_with_examples(): void
    {
        $admin = $this->makeUser('admin');

        $response = $this->actingAsUser($admin)->postJson('/api/admin/vocabularies', [
            'term' => 'mitigate',
            'type' => 'word',
            'ipa' => '',
            'meaning_vi' => 'giảm nhẹ',
            'level' => '',
            'topic' => 'Environment',
            'synonyms' => ['alleviate', '', 'ease'],
            'collocations' => ['mitigate the effects'],
            'creation_mode' => 'ai',
            'status' => 'published',
            'examples' => [
                ['sentence' => 'Trees mitigate flooding.', 'translation_vi' => 'Cây giảm lũ.', 'highlight' => 'mitigate', 'source' => 'ai'],
                ['sentence' => '   '],
                ['id' => 999, 'sentence' => 'We must mitigate risks.'],
            ],
        ]);

        $response->assertCreated()
            ->assertJsonPath('term', 'mitigate')
            ->assertJsonPath('ipa', null)
            ->assertJsonPath('level', null)
            ->assertJsonPath('status', 'published')
            ->assertJsonPath('creation_mode', 'ai')
            ->assertJsonPath('synonyms', ['alleviate', 'ease'])
            ->assertJsonPath('antonyms', [])
            ->assertJsonPath('related_phrases', [])
            ->assertJsonPath('examples_count', 2)
            ->assertJsonCount(2, 'examples')
            ->assertJsonPath('examples.0.sentence', 'Trees mitigate flooding.')
            ->assertJsonPath('examples.0.source', 'ai')
            ->assertJsonPath('examples.0.position', 0)
            ->assertJsonPath('examples.1.sentence', 'We must mitigate risks.')
            ->assertJsonPath('examples.1.source', 'manual')
            ->assertJsonPath('examples.1.position', 1)
            ->assertJsonStructure([
                'id', 'term', 'type', 'ipa', 'part_of_speech', 'definition_en', 'meaning_vi', 'level', 'topic',
                'synonyms', 'antonyms', 'collocations', 'related_phrases', 'usage_note', 'creation_mode', 'status',
                'published_at', 'created_at', 'updated_at', 'examples_count',
                'examples' => [['id', 'sentence', 'translation_vi', 'highlight', 'source', 'position']],
            ]);

        $this->assertNotNull($response->json('published_at'));
        $this->assertDatabaseHas('vocabularies', ['term' => 'mitigate', 'created_by' => $admin->id]);
    }

    public function test_create_validates_input(): void
    {
        $this->actingAsUser($this->makeUser('admin'))
            ->postJson('/api/admin/vocabularies', [
                'term' => '',
                'type' => 'banana',
                'level' => 'Z9',
                'status' => 'archived',
                'examples' => array_fill(0, 31, ['sentence' => 'x']),
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['term', 'type', 'level', 'status', 'examples']);
    }

    public function test_update_syncs_examples_without_touching_other_vocabularies(): void
    {
        $admin = $this->makeUser('admin');
        $vocabulary = $this->makeVocabulary(['term' => 'resilient'], ['First sentence.', 'Second sentence.']);
        $other = $this->makeVocabulary(['term' => 'other'], ['Other one.', 'Other two.']);
        $originalPublishedAt = $vocabulary->fresh()->published_at->toJSON();

        [$keep, $remove] = $vocabulary->examples()->get()->all();
        $foreign = $other->examples()->first();

        $response = $this->actingAsUser($admin)->putJson("/api/admin/vocabularies/{$vocabulary->id}", [
            'term' => 'resilient',
            'meaning_vi' => 'kiên cường',
            'status' => 'published',
            'examples' => [
                ['sentence' => 'Brand new sentence.', 'source' => 'ai'],
                ['id' => $keep->id, 'sentence' => 'First sentence, edited.', 'translation_vi' => 'Đã sửa'],
                ['id' => $foreign->id, 'sentence' => 'Hijack attempt.'],
            ],
        ]);

        $response->assertOk()
            ->assertJsonPath('meaning_vi', 'kiên cường')
            ->assertJsonPath('published_at', $originalPublishedAt)
            ->assertJsonCount(3, 'examples')
            ->assertJsonPath('examples.0.sentence', 'Brand new sentence.')
            ->assertJsonPath('examples.1.id', $keep->id)
            ->assertJsonPath('examples.1.sentence', 'First sentence, edited.')
            ->assertJsonPath('examples.1.position', 1)
            ->assertJsonPath('examples.2.sentence', 'Hijack attempt.');

        $this->assertNotEquals($foreign->id, $response->json('examples.2.id'));
        $this->assertDatabaseMissing('vocabulary_examples', ['id' => $remove->id]);
        $this->assertDatabaseHas('vocabulary_examples', ['id' => $keep->id, 'translation_vi' => 'Đã sửa']);

        // The other vocabulary's examples are untouched.
        $this->assertSame(
            ['Other one.', 'Other two.'],
            $other->examples()->pluck('sentence')->all()
        );
        $this->assertDatabaseHas('vocabulary_examples', [
            'id' => $foreign->id,
            'vocabulary_id' => $other->id,
            'sentence' => 'Other one.',
        ]);

        // Becoming draft clears published_at.
        $this->putJson("/api/admin/vocabularies/{$vocabulary->id}", [
            'term' => 'resilient',
            'status' => 'draft',
            'examples' => [],
        ])->assertOk()
            ->assertJsonPath('status', 'draft')
            ->assertJsonPath('published_at', null)
            ->assertJsonPath('examples_count', 0);
    }

    public function test_admin_index_filters_and_counts_examples(): void
    {
        $admin = $this->makeUser('admin');
        $this->makeVocabulary(['term' => 'alpha', 'level' => 'B2'], ['One.', 'Two.']);
        $this->makeVocabulary(['term' => 'beta', 'status' => 'draft', 'meaning_vi' => 'thử nghiệm']);
        $this->makeVocabulary(['term' => 'gamma', 'type' => 'idiom', 'creation_mode' => 'ai']);

        $this->actingAsUser($admin)->getJson('/api/admin/vocabularies')
            ->assertOk()
            ->assertJsonPath('total', 3)
            ->assertJsonPath('per_page', 10)
            ->assertJsonStructure(['data', 'current_page', 'last_page', 'per_page', 'total']);

        $this->getJson('/api/admin/vocabularies?search=alp')
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.term', 'alpha')
            ->assertJsonPath('data.0.examples_count', 2);

        $this->getJson('/api/admin/vocabularies?search=' . urlencode('thử'))->assertJsonPath('data.0.term', 'beta');
        $this->getJson('/api/admin/vocabularies?status=draft')->assertJsonPath('total', 1);
        $this->getJson('/api/admin/vocabularies?type=idiom&creation_mode=ai')->assertJsonPath('data.0.term', 'gamma');
        $this->getJson('/api/admin/vocabularies?level=B2')->assertJsonPath('total', 1);
        $this->getJson('/api/admin/vocabularies?per_page=500')->assertJsonPath('per_page', 100);
    }

    public function test_admin_show_status_and_delete(): void
    {
        $admin = $this->makeUser('admin');
        $draft = $this->makeVocabulary(['term' => 'draft-term', 'status' => 'draft'], ['Example.']);

        $this->actingAsUser($admin)->getJson("/api/admin/vocabularies/{$draft->id}")
            ->assertOk()
            ->assertJsonPath('status', 'draft')
            ->assertJsonCount(1, 'examples');

        $published = $this->patchJson("/api/admin/vocabularies/{$draft->id}/status", ['status' => 'published'])
            ->assertOk()
            ->assertJsonPath('status', 'published');
        $this->assertNotNull($published->json('published_at'));

        $this->patchJson("/api/admin/vocabularies/{$draft->id}/status", ['status' => 'nope'])->assertStatus(422);

        $this->deleteJson("/api/admin/vocabularies/{$draft->id}")->assertNoContent();
        $this->assertDatabaseMissing('vocabularies', ['id' => $draft->id]);
        $this->assertSame(0, VocabularyExample::count());

        $this->getJson("/api/admin/vocabularies/{$draft->id}")->assertNotFound();
    }

    public function test_non_admin_is_forbidden_from_admin_routes(): void
    {
        $vocabulary = $this->makeVocabulary();
        $this->actingAsUser($this->makeUser('user'));

        $this->getJson('/api/admin/vocabularies')->assertForbidden()->assertJsonStructure(['message']);
        $this->postJson('/api/admin/vocabularies', ['term' => 'x'])->assertForbidden();
        $this->getJson("/api/admin/vocabularies/{$vocabulary->id}")->assertForbidden();
        $this->putJson("/api/admin/vocabularies/{$vocabulary->id}", ['term' => 'x'])->assertForbidden();
        $this->patchJson("/api/admin/vocabularies/{$vocabulary->id}/status", ['status' => 'draft'])->assertForbidden();
        $this->deleteJson("/api/admin/vocabularies/{$vocabulary->id}")->assertForbidden();
        $this->postJson('/api/admin/vocabularies/ai/generate', ['term' => 'x'])->assertForbidden();
        $this->postJson('/api/admin/vocabularies/ai/example', ['term' => 'x', 'mode' => 'more'])->assertForbidden();
        $this->postJson('/api/admin/vocabularies/ai/translate', ['term' => 'x', 'sentences' => ['a']])->assertForbidden();

        $this->assertSame(1, Vocabulary::count());
    }

    public function test_guest_is_unauthorized(): void
    {
        $this->getJson('/api/admin/vocabularies')->assertUnauthorized();
        $this->getJson('/api/vocabularies')->assertUnauthorized();
    }
}
