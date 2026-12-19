<?php

namespace Tests\Feature\Vocabulary;

use App\Models\Vocabulary;
use App\Services\AiApiKeyManager;
use Illuminate\Support\Facades\Http;

class VocabularyAiTest extends VocabularyTestCase
{
    private function withGeminiKeys(array $keys): void
    {
        $this->mock(AiApiKeyManager::class, function ($mock) use ($keys) {
            $mock->shouldReceive('getKeys')->with('gemini')->andReturn($keys);
            $mock->shouldReceive('getModel')->with('gemini', 'gemini-2.5-flash')->andReturn('gemini-2.5-flash');
        });
    }

    private function fakeGemini(array $payload): void
    {
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => json_encode($payload, JSON_UNESCAPED_UNICODE)]]],
                ]],
            ]),
        ]);
    }

    public function test_ai_endpoints_return_503_without_keys_and_never_call_the_network(): void
    {
        Http::fake();
        $this->withGeminiKeys([]);
        $this->actingAsUser($this->makeUser('admin'));

        $this->postJson('/api/admin/vocabularies/ai/generate', ['term' => 'resilience'])
            ->assertStatus(503)->assertJsonStructure(['message']);
        $this->postJson('/api/admin/vocabularies/ai/example', ['term' => 'resilience', 'mode' => 'more', 'count' => 2])
            ->assertStatus(503)->assertJsonStructure(['message']);
        $this->postJson('/api/admin/vocabularies/ai/translate', ['term' => 'resilience', 'sentences' => ['Hello.']])
            ->assertStatus(503)->assertJsonStructure(['message']);

        Http::assertNothingSent();
    }

    public function test_ai_endpoints_validate_input_with_422(): void
    {
        Http::fake();
        $this->withGeminiKeys([]);
        $this->actingAsUser($this->makeUser('admin'));

        $this->postJson('/api/admin/vocabularies/ai/generate', ['examples_count' => 11, 'instructions' => str_repeat('a', 1001)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['term', 'examples_count', 'instructions']);

        $this->postJson('/api/admin/vocabularies/ai/example', ['term' => 'x', 'mode' => 'improve'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['sentence']);

        $this->postJson('/api/admin/vocabularies/ai/example', ['term' => 'x', 'mode' => 'weird', 'count' => 6])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['mode', 'count']);

        $this->postJson('/api/admin/vocabularies/ai/translate', ['term' => 'x', 'sentences' => []])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['sentences']);

        $this->postJson('/api/admin/vocabularies/ai/translate', ['term' => 'x', 'sentences' => array_fill(0, 31, 'a')])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['sentences']);

        Http::assertNothingSent();
    }

    public function test_generate_normalises_ai_output(): void
    {
        $this->withGeminiKeys(['test-key']);
        $this->fakeGemini([
            'term' => 'Resilient',
            'type' => 'ADJECTIVE?',
            'ipa' => '/rɪˈzɪl.i.ənt/',
            'part_of_speech' => 'adjective',
            'definition_en' => 'Able to recover quickly.',
            'meaning_vi' => 'kiên cường',
            'level' => 'c1',
            'synonyms' => 'tough, hardy',
            'collocations' => ['resilient economy', '', 'resilient economy'],
            'examples' => [
                ['sentence' => 'Children are often more Resilient than adults.', 'translation_vi' => 'Trẻ em thường kiên cường hơn người lớn.', 'highlight' => 'resilient'],
                ['sentence' => 'A resilient economy recovers fast.', 'translation_vi' => 'Một nền kinh tế vững vàng phục hồi nhanh.', 'highlight' => 'not-in-sentence'],
                ['sentence' => 'Extra sentence beyond the requested count.'],
            ],
        ]);

        $this->actingAsUser($this->makeUser('admin'))
            ->postJson('/api/admin/vocabularies/ai/generate', ['term' => 'resilient', 'examples_count' => 2, 'topic' => 'Psychology'])
            ->assertOk()
            ->assertJsonPath('vocabulary.term', 'resilient')
            ->assertJsonPath('vocabulary.type', 'word')
            ->assertJsonPath('vocabulary.level', 'C1')
            ->assertJsonPath('vocabulary.topic', 'Psychology')
            ->assertJsonPath('vocabulary.synonyms', ['tough', 'hardy'])
            ->assertJsonPath('vocabulary.antonyms', [])
            ->assertJsonPath('vocabulary.collocations', ['resilient economy'])
            ->assertJsonPath('vocabulary.related_phrases', [])
            ->assertJsonPath('vocabulary.usage_note', '')
            ->assertJsonCount(2, 'vocabulary.examples')
            ->assertJsonPath('vocabulary.examples.0.highlight', 'Resilient')
            ->assertJsonPath('vocabulary.examples.1.highlight', 'resilient');

        Http::assertSent(static fn ($request) =>
            data_get($request->data(), 'generationConfig.responseMimeType') === 'application/json'
            && $request->hasHeader('x-goog-api-key', 'test-key')
        );
        $this->assertSame(0, Vocabulary::count());
    }

    public function test_example_and_translate_success_paths(): void
    {
        $this->withGeminiKeys(['test-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::sequence()
                ->push(['candidates' => [['content' => ['parts' => [['text' => json_encode(['examples' => [
                    ['sentence' => 'Old sentence.', 'translation_vi' => 'Cũ', 'highlight' => 'x'],
                    ['sentence' => 'Cities must be resilient.', 'translation_vi' => 'Các thành phố phải kiên cường.', 'highlight' => 'resilient'],
                    ['sentence' => 'Be resilient.', 'translation_vi' => 'Hãy kiên cường.', 'highlight' => 'resilient'],
                ]])]]]]]])
                ->push(['candidates' => [['content' => ['parts' => [['text' => '```json' . "\n" . json_encode(['translations' => ['Xin chào.', 'Tạm biệt.']]) . "\n```"]]]]]]),
        ]);

        $this->actingAsUser($this->makeUser('admin'))
            ->postJson('/api/admin/vocabularies/ai/example', [
                'term' => 'resilient',
                'mode' => 'more',
                'count' => 2,
                'existing_sentences' => ['Old sentence.'],
            ])
            ->assertOk()
            ->assertJsonCount(2, 'examples')
            ->assertJsonPath('examples.0.sentence', 'Cities must be resilient.');

        $this->postJson('/api/admin/vocabularies/ai/translate', ['term' => 'hello', 'sentences' => ['Hello.', 'Goodbye.']])
            ->assertOk()
            ->assertExactJson(['translations' => ['Xin chào.', 'Tạm biệt.']]);
    }

    public function test_returns_503_when_every_key_fails(): void
    {
        $this->withGeminiKeys(['key-1', 'key-2']);
        Http::fake(['generativelanguage.googleapis.com/*' => Http::response(['error' => 'quota'], 429)]);

        $this->actingAsUser($this->makeUser('admin'))
            ->postJson('/api/admin/vocabularies/ai/translate', ['term' => 'x', 'sentences' => ['One.']])
            ->assertStatus(503);

        Http::assertSentCount(2);
    }
}
