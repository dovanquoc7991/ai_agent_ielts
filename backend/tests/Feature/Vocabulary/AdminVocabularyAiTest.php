<?php

namespace Tests\Feature\Vocabulary;

use App\Models\AuditLog;
use App\Models\VocabDeck;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/** Admin vocabulary: AI drafts of topics and words (nothing saved), topic create and bulk word add. */
class AdminVocabularyAiTest extends VocabularyTestCase
{
    private const URL = '/api/v1/admin/vocabulary';

    protected function setUp(): void
    {
        parent::setUp();
        config(['exam.writing.ai.enabled' => true, 'exam.writing.ai.provider' => 'openai', 'services.openai.key' => 'sk-test-ABCDEFGH12345']);
        $this->topic('education');
    }

    private function reply(array|string $content): array
    {
        return ['choices' => [['message' => ['content' => is_array($content) ? json_encode($content) : $content], 'finish_reason' => 'stop']]];
    }

    private function wordRow(string $word, array $over = []): array
    {
        return $over + ['level' => 'Basic', 'word' => $word, 'part_of_speech' => 'noun', 'ipa_uk' => '/x/', 'vietnamese_meaning' => 'nghia '.$word,
            'english_definition' => 'def '.$word, 'examples' => ["The {$word} is here."]];
    }

    public function test_topic_drafts_are_validated_made_unique_and_not_saved(): void
    {
        Http::fake(['*' => Http::response($this->reply("```json\n".json_encode(['topics' => [
            ['slug' => 'education', 'name' => 'Space', 'name_vi' => 'Khong gian'],      // slug taken: suffixed
            ['slug' => 'Bad Slug!', 'name' => 'Oceans', 'name_vi' => 'Dai duong'],      // slug normalised
            ['slug' => 'x', 'name' => 'Education', 'name_vi' => 'Giao duc'],            // name taken: dropped
            ['slug' => 'y', 'name' => '', 'name_vi' => 'Thieu'],                        // invalid
        ]])."\n```"))]);

        $res = $this->actingAs($this->admin)->postJson(self::URL.'/ai/topics/draft', ['theme' => 'nature', 'count' => 4])->assertOk();
        $this->assertSame([['slug' => 'education-2', 'name' => 'Space', 'name_vi' => 'Khong gian'], ['slug' => 'bad-slug', 'name' => 'Oceans', 'name_vi' => 'Dai duong']], $res->json('data.drafts'));
        $res->assertJsonPath('data.dropped', ['invalid' => 1, 'duplicate' => 1])->assertJsonPath('data.requested', 4)->assertJsonPath('data.provider', 'openai');
        $this->assertSame(1, VocabTopic::query()->count());
    }

    public function test_word_drafts_flag_bank_duplicates_drop_invalid_and_send_only_admin_content(): void
    {
        $this->word('curriculum'); // in the bank, topic education
        Http::fake(['*' => Http::response($this->reply(['words' => [
            $this->wordRow('curriculum'),
            $this->wordRow('lecture'),
            $this->wordRow('lecture'),                                    // repeated in the batch
            $this->wordRow('tutor', ['part_of_speech' => 'Not Valid!']),   // invalid pos
            $this->wordRow('seminar', ['examples' => []]),                 // invalid
            $this->wordRow('campus', ['level' => 'Expert']),               // invalid level
        ]]))]);

        $res = $this->actingAs($this->admin)->postJson(self::URL.'/ai/words/draft', ['topic_slug' => 'education', 'count' => 6, 'notes' => 'academic words'])->assertOk();
        $words = array_column($res->json('data.drafts'), 'word');
        $this->assertSame(['curriculum', 'lecture'], $words);
        $this->assertSame('curriculum', $res->json('data.drafts.0.duplicate_of.word'));
        $this->assertSame('education', $res->json('data.drafts.0.duplicate_of.topic'));
        $this->assertNull($res->json('data.drafts.1.duplicate_of'));
        $res->assertJsonPath('data.dropped', ['invalid' => 3, 'duplicate' => 1]);
        $this->assertSame(1, VocabWord::query()->count());

        Http::assertSent(function (Request $r) {
            $body = json_encode($r->data(), JSON_UNESCAPED_SLASHES);
            $this->assertStringContainsString('<topic>Education</topic>', $body);
            $this->assertStringContainsString('academic words', $body);
            $this->assertStringContainsString('curriculum', $body); // excluded word of the topic
            foreach ([$this->learner->email, $this->admin->email, $this->admin->name] as $private) {
                $this->assertStringNotContainsString((string) $private, $body);
            }

            return true;
        });
    }

    public function test_invalid_json_is_asked_again_once(): void
    {
        Http::fake(['*' => Http::sequence()->push($this->reply('sorry, no JSON'))->push($this->reply(['words' => [$this->wordRow('lecture')]]))]);
        $this->actingAs($this->admin)->postJson(self::URL.'/ai/words/draft', ['theme' => 'university life', 'count' => 1])->assertOk()->assertJsonPath('data.drafts.0.word', 'lecture');
        Http::assertSentCount(2);
    }

    public function test_invalid_json_twice_is_a_502_invalid_output(): void
    {
        Http::fake(['*' => Http::response($this->reply('still not json'))]);
        $this->actingAs($this->admin)->postJson(self::URL.'/ai/words/draft', ['theme' => 'university life', 'count' => 1])->assertStatus(502)->assertJsonPath('reason', 'invalid_output');
        Http::assertSentCount(2);
    }

    public function test_a_forced_level_overrides_the_ai_level(): void
    {
        Http::fake(['*' => Http::response($this->reply(['words' => [$this->wordRow('lecture', ['level' => 'Advanced'])]]))]);
        $this->actingAs($this->admin)->postJson(self::URL.'/ai/words/draft', ['theme' => 'x', 'count' => 1, 'level' => 'Fundamental'])->assertOk()->assertJsonPath('data.drafts.0.level', 'Fundamental');
    }

    public function test_ai_errors_map_to_http_status_and_reason(): void
    {
        $this->actingAs($this->admin);
        $body = ['theme' => 'travel', 'count' => 2];

        config(['exam.writing.ai.enabled' => false]);
        $this->postJson(self::URL.'/ai/topics/draft', $body)->assertStatus(503)->assertJsonPath('reason', 'ai_disabled');

        config(['exam.writing.ai.enabled' => true, 'services.openai.key' => '']);
        $this->postJson(self::URL.'/ai/topics/draft', $body)->assertStatus(422)->assertJsonPath('reason', 'provider_not_configured');

        config(['services.openai.key' => 'sk-test-ABCDEFGH12345']);
        $http = 200;
        Http::fake(function () use (&$http) {
            return Http::response(['error' => ['message' => 'x']], $http);
        });
        foreach ([[429, 503, 'provider_rate_limited'], [500, 502, 'provider_unavailable'], [401, 422, 'provider_rejected'], [404, 422, 'provider_model_not_found']] as [$code, $status, $reason]) {
            $http = $code;
            $this->postJson(self::URL.'/ai/topics/draft', $body)->assertStatus($status)->assertJsonPath('reason', $reason);
        }
        $this->assertSame(1, VocabTopic::query()->count());
    }

    public function test_draft_input_is_validated(): void
    {
        $this->actingAs($this->admin);
        $this->postJson(self::URL.'/ai/topics/draft', ['theme' => 'a', 'count' => 11])->assertStatus(422);
        $this->postJson(self::URL.'/ai/topics/draft', ['theme' => str_repeat('a', 201), 'count' => 1])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['count' => 5])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['topic_slug' => 'nope', 'count' => 5])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['theme' => 'a', 'count' => 31])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['theme' => 'a', 'count' => 3, 'notes' => str_repeat('n', 301)])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['theme' => 'a', 'count' => 3, 'level' => 'Expert'])->assertStatus(422);
    }

    public function test_draft_endpoints_are_throttled(): void
    {
        Http::fake(['*' => Http::response($this->reply(['topics' => []]))]);
        $this->actingAs($this->admin);
        for ($i = 0; $i < 10; $i++) {
            $this->postJson(self::URL.'/ai/topics/draft', ['theme' => 'a', 'count' => 1])->assertOk();
        }
        $this->postJson(self::URL.'/ai/topics/draft', ['theme' => 'a', 'count' => 1])->assertStatus(429);
    }

    public function test_a_topic_is_created_with_its_decks_and_audited(): void
    {
        $this->actingAs($this->admin);
        $res = $this->postJson(self::URL.'/topics', ['slug' => 'space', 'name' => ' Space <b>travel</b> ', 'name_vi' => 'Khong gian'])->assertCreated();
        $res->assertJsonPath('data.id', 'space')->assertJsonPath('data.name', 'Space travel')->assertJsonPath('data.words_count', 0);
        $topic = VocabTopic::query()->where('slug', 'space')->firstOrFail();
        $this->assertSame(2, $topic->position);
        $this->assertSame(3, VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->count());
        $this->audit('vocab_topic.created');

        $this->postJson(self::URL.'/topics', ['slug' => 'space', 'name' => 'Other', 'name_vi' => 'x'])->assertStatus(422);
        $this->postJson(self::URL.'/topics', ['slug' => 'other', 'name' => 'Space travel', 'name_vi' => 'x'])->assertStatus(422);
        $this->postJson(self::URL.'/topics', ['slug' => 'Bad Slug', 'name' => 'Other', 'name_vi' => 'x'])->assertStatus(422);
    }

    public function test_bulk_add_creates_words_and_skips_duplicates(): void
    {
        $this->word('curriculum');
        $this->actingAs($this->admin);
        $res = $this->postJson(self::URL.'/topics/education/words/bulk', ['words' => [
            $this->wordRow('lecture'), $this->wordRow('curriculum'), $this->wordRow('lecture'), $this->wordRow('tutor', ['level' => 'Advanced']),
        ]])->assertCreated();
        $this->assertSame(['lecture', 'tutor'], array_column($res->json('data.created'), 'word'));
        $this->assertSame([1, 2], array_column($res->json('data.skipped'), 'index'));
        $this->assertSame('duplicate_word', $res->json('data.skipped.0.reason'));
        $this->assertSame(3, VocabWord::query()->count());
        $this->assertSame(2, AuditLog::query()->where('action', 'vocab_word.created')->count());
    }

    public function test_bulk_add_is_validated_as_a_whole(): void
    {
        $this->actingAs($this->admin);
        $this->postJson(self::URL.'/topics/education/words/bulk', ['words' => [$this->wordRow('lecture'), $this->wordRow('tutor', ['examples' => []])]])->assertStatus(422);
        $this->postJson(self::URL.'/topics/education/words/bulk', ['words' => array_map(fn ($i) => $this->wordRow("w$i"), range(1, 31))])->assertStatus(422);
        $this->postJson(self::URL.'/topics/education/words/bulk', ['words' => []])->assertStatus(422);
        $this->postJson(self::URL.'/topics/nope/words/bulk', ['words' => [$this->wordRow('lecture')]])->assertStatus(404);
        $this->assertSame(0, VocabWord::query()->count());
    }
}
