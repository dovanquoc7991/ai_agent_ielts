<?php

namespace Tests\Feature\Admin;

use App\Models\AppSetting;
use App\Models\AuditLog;
use App\Models\User;
use App\Services\Admin\AiSettings;
use App\Services\Writing\AiEvaluationProvider;
use App\Services\Writing\AiProviderException;
use App\Services\Writing\AnthropicProvider;
use App\Services\Writing\FakeAiProvider;
use App\Services\Writing\FallbackAiProvider;
use App\Services\Writing\GeminiProvider;
use App\Services\Writing\OpenAiCompatibleProvider;
use App\Services\Writing\OpenAiProvider;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AiSettingsTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'AIzaSyTESTKEY1234567890abcdWXYZ';

    private const OPENAI_KEY = 'sk-proj-OPENAISECRET9876';

    private const CLAUDE_KEY = 'sk-ant-api03-CLAUDESECRET5432';

    private const INPUT = ['task_type' => 'Writing Task 2', 'task_prompt' => 'P', 'essay' => 'My </essay> essay', 'language' => 'en', 'min_words' => 250];

    private const RESULT = ['criteria' => ['task_response' => 6, 'coherence_cohesion' => 6, 'lexical_resource' => 6, 'grammatical_range' => 6], 'feedback' => 'ok'];

    private function admin(): User
    {
        return User::factory()->admin()->create();
    }

    private function save(array $body)
    {
        return $this->putJson('/api/v1/admin/ai-settings', $body);
    }

    public function test_requires_admin(): void
    {
        $this->getJson('/api/v1/admin/ai-settings')->assertStatus(401);
        $this->putJson('/api/v1/admin/ai-settings', [])->assertStatus(401);
        $this->postJson('/api/v1/admin/ai-settings/test')->assertStatus(401);

        $this->actingAs(User::factory()->create());
        $this->getJson('/api/v1/admin/ai-settings')->assertStatus(403);
        $this->putJson('/api/v1/admin/ai-settings', ['enabled' => false])->assertStatus(403);
        $this->postJson('/api/v1/admin/ai-settings/test')->assertStatus(403);
        $this->assertSame(0, AppSetting::query()->count());
    }

    public function test_defaults_come_from_config_and_secret_is_not_returned(): void
    {
        config(['services.gemini.key' => self::KEY, 'services.gemini.model' => 'm-env', 'exam.writing.ai.monthly_user_limit' => 7]);
        $this->actingAs($this->admin());

        $res = $this->getJson('/api/v1/admin/ai-settings')->assertOk()
            ->assertJsonPath('data.active_provider', 'gemini')
            ->assertJsonPath('data.fallback_provider', null)
            ->assertJsonPath('data.providers.gemini.model', 'm-env')
            ->assertJsonPath('data.providers.gemini.key_set', true)
            ->assertJsonPath('data.providers.gemini.key_hint', '****WXYZ')
            ->assertJsonPath('data.providers.gemini.base_url', 'https://generativelanguage.googleapis.com/v1beta')
            ->assertJsonPath('data.providers.openai.key_set', false)
            ->assertJsonPath('data.providers.openai_compatible.base_url', null)
            ->assertJsonPath('data.providers.openai_compatible.base_url_required', true)
            ->assertJsonPath('data.monthly_user_limit', 7)
            ->assertJsonPath('data.overridden.monthly_user_limit', false)
            ->assertJsonPath('data.overridden.providers.gemini.api_key', false);
        $this->assertContains('gemini-2.5-flash', $res->json('data.providers.gemini.suggested_models'));
        $this->assertSame(['gemini', 'openai', 'anthropic', 'openai_compatible', 'fake'], array_column($res->json('data.provider_options'), 'id'));
        $this->assertStringNotContainsString(self::KEY, $res->getContent());
    }

    public function test_update_stores_per_provider_values_encrypted_and_audits_without_secrets(): void
    {
        config(['exam.writing.ai.monthly_user_limit' => 7]);
        $this->actingAs($this->admin());

        $res = $this->save([
            'active_provider' => 'openai', 'fallback_provider' => 'anthropic', 'enabled' => false, 'monthly_user_limit' => 3, 'rate_per_minute' => 9, 'timeout' => 30,
            'providers' => [
                'gemini' => ['api_key' => self::KEY, 'model' => 'gemini-x'],
                'openai' => ['api_key' => self::OPENAI_KEY, 'model' => 'gpt-4o'],
                'anthropic' => ['api_key' => self::CLAUDE_KEY, 'model' => 'claude-haiku-4-5'],
                'openai_compatible' => ['model' => 'meta-llama/Llama-3-70b', 'base_url' => 'https://llm.example.com/v1'],
            ],
        ])->assertOk()
            ->assertJsonPath('data.active_provider', 'openai')
            ->assertJsonPath('data.fallback_provider', 'anthropic')
            ->assertJsonPath('data.providers.openai.key_set', true)
            ->assertJsonPath('data.providers.openai.key_hint', '****9876')
            ->assertJsonPath('data.providers.openai_compatible.base_url', 'https://llm.example.com/v1')
            ->assertJsonPath('data.timeout', 30)
            ->assertJsonPath('data.overridden.providers.openai.api_key', true);
        foreach ([self::KEY, self::OPENAI_KEY, self::CLAUDE_KEY] as $secret) {
            $this->assertStringNotContainsString($secret, $res->getContent());
        }

        foreach (['gemini' => 'TESTKEY', 'openai' => 'OPENAISECRET', 'anthropic' => 'CLAUDESECRET'] as $id => $marker) {
            $row = DB::table('app_settings')->where('key', "ai.$id.api_key")->first();
            $this->assertStringNotContainsString($marker, $row->value);
            $this->assertSame(1, (int) $row->is_secret);
        }
        $this->assertSame('gpt-4o', DB::table('app_settings')->where('key', 'ai.openai.model')->value('value'));

        $audit = AuditLog::query()->where('action', 'ai_settings.updated')->firstOrFail();
        $json = json_encode($audit->getAttributes());
        foreach (['TESTKEY', 'OPENAISECRET', 'CLAUDESECRET'] as $marker) {
            $this->assertStringNotContainsString($marker, $json);
        }
        $this->assertSame('changed', $audit->after['changes']['openai.key']);
        $this->assertSame('gpt-4o', $audit->after['changes']['openai.model']);
        $this->assertSame(3, $audit->after['changes']['monthly_user_limit']);
    }

    public function test_empty_key_keeps_existing_clear_removes_and_null_resets_to_default(): void
    {
        config(['exam.writing.ai.monthly_user_limit' => 7, 'services.openai.key' => '']);
        $this->actingAs($this->admin());
        $this->save(['monthly_user_limit' => 3, 'providers' => ['openai' => ['api_key' => self::OPENAI_KEY, 'model' => 'm1']]])->assertOk();

        $this->save(['providers' => ['openai' => ['api_key' => '', 'model' => 'm2']]])
            ->assertOk()->assertJsonPath('data.providers.openai.key_set', true)->assertJsonPath('data.providers.openai.model', 'm2');
        $this->assertSame(self::OPENAI_KEY, app(AiSettings::class)->provider('openai', 'api_key'));

        $this->save(['monthly_user_limit' => null, 'providers' => ['openai' => ['model' => null]]])
            ->assertOk()->assertJsonPath('data.monthly_user_limit', 7)->assertJsonPath('data.providers.openai.model', 'gpt-4o-mini');

        $this->save(['providers' => ['openai' => ['clear_api_key' => true]]])
            ->assertOk()->assertJsonPath('data.providers.openai.key_set', false)->assertJsonPath('data.providers.openai.key_hint', null);
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.openai.api_key']);
    }

    public function test_legacy_gemini_rows_still_apply_and_are_cleared_with_the_new_key(): void
    {
        config(['services.gemini.key' => '']);
        foreach (['provider' => ['fake', false], 'gemini_api_key' => [self::KEY, true], 'gemini_model' => ['legacy-model', false], 'gemini_timeout' => ['33', false]] as $name => [$value, $secret]) {
            $row = new AppSetting(['key' => 'ai.'.$name, 'is_secret' => $secret]);
            $row->setPlain($value);
            $row->save();
        }
        $this->actingAs($this->admin());

        $this->getJson('/api/v1/admin/ai-settings')->assertOk()
            ->assertJsonPath('data.active_provider', 'fake')
            ->assertJsonPath('data.providers.gemini.key_set', true)
            ->assertJsonPath('data.providers.gemini.model', 'legacy-model')
            ->assertJsonPath('data.timeout', 33)
            ->assertJsonPath('data.overridden.providers.gemini.api_key', true);

        $newKey = 'NEWKEY12345678';
        $this->save(['providers' => ['gemini' => ['api_key' => $newKey]]])->assertOk();
        $this->assertSame($newKey, app(AiSettings::class)->provider('gemini', 'api_key')); // the new row wins

        $this->save(['providers' => ['gemini' => ['clear_api_key' => true]]])->assertOk()->assertJsonPath('data.providers.gemini.key_set', false);
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.gemini_api_key']);
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.gemini.api_key']);
    }

    public function test_validation(): void
    {
        $this->actingAs($this->admin());
        $this->save([
            'enabled' => 'maybe', 'active_provider' => 'bard', 'fallback_provider' => 'fake', 'monthly_user_limit' => -1, 'monthly_global_cap' => 'x',
            'rate_per_minute' => 0, 'timeout' => 500, 'connect_timeout' => 0,
            'providers' => ['gemini' => ['api_key' => 'short', 'model' => 'bad model!'], 'openai' => ['base_url' => 'http://api.example.com']],
        ])->assertStatus(422)->assertJsonValidationErrors([
            'enabled', 'active_provider', 'fallback_provider', 'monthly_user_limit', 'monthly_global_cap', 'rate_per_minute', 'timeout', 'connect_timeout',
            'providers.gemini.api_key', 'providers.gemini.model', 'providers.openai.base_url',
        ]);
        $this->assertSame(0, AppSetting::query()->count());
    }

    public function test_fallback_must_differ_and_compatible_provider_needs_a_base_url(): void
    {
        config(['services.openai_compatible.base_url' => '']);
        $this->actingAs($this->admin());

        $this->save(['active_provider' => 'openai', 'fallback_provider' => 'openai'])->assertStatus(422)->assertJsonValidationErrors(['fallback_provider']);
        $this->save(['active_provider' => 'openai_compatible'])->assertStatus(422)->assertJsonValidationErrors(['providers.openai_compatible.base_url']);
        $this->save(['active_provider' => 'openai_compatible', 'providers' => ['openai_compatible' => ['base_url' => 'https://llm.example.com/v1']]])->assertOk();
        $this->save(['active_provider' => null])->assertOk()->assertJsonPath('data.active_provider', 'gemini');
    }

    public function test_base_url_ssrf_validation(): void
    {
        $this->actingAs($this->admin());
        $bad = ['http://llm.example.com/v1', 'https://127.0.0.1/v1', 'https://localhost/v1', 'https://10.0.0.5/v1', 'https://192.168.1.10/v1',
            'https://169.254.169.254/latest', 'https://[::1]/v1', 'https://2130706433/v1', 'https://svc.internal/v1', 'https://user:pw@llm.example.com/v1', 'ftp://x.example.com', 'not a url'];
        foreach ($bad as $url) {
            $this->save(['providers' => ['openai_compatible' => ['base_url' => $url]]])
                ->assertStatus(422)->assertJsonValidationErrors(['providers.openai_compatible.base_url']);
        }
        $this->assertSame(0, AppSetting::query()->count());
        $this->save(['providers' => ['openai_compatible' => ['base_url' => 'https://8.8.8.8/v1']]])->assertOk();

        // The check is repeated at call time, so a stored unsafe URL is never contacted.
        Http::fake();
        DB::table('app_settings')->where('key', 'ai.openai_compatible.base_url')->update(['value' => 'https://127.0.0.1/v1']);
        $this->save(['providers' => ['openai_compatible' => ['model' => 'm']]])->assertOk();
        $this->postJson('/api/v1/admin/ai-settings/test', ['provider' => 'openai_compatible'])->assertJsonPath('data.error_code', 'provider_rejected');
        Http::assertNothingSent();

        // Local environment: http and private hosts are allowed.
        $this->app['env'] = 'local';
        $this->save(['providers' => ['openai_compatible' => ['base_url' => 'http://localhost:11434/v1']]])->assertOk();
    }

    public function test_fake_provider_is_refused_in_production(): void
    {
        $this->actingAs($this->admin());
        $this->save(['active_provider' => 'fake'])->assertOk()->assertJsonPath('data.active_provider', 'fake');

        $this->app['env'] = 'production';
        $this->save(['active_provider' => 'fake'])->assertStatus(422)->assertJsonValidationErrors(['active_provider']);
        $this->getJson('/api/v1/admin/ai-settings')->assertOk()
            ->assertJsonPath('data.provider_options.0.id', 'gemini')->assertJsonCount(4, 'data.provider_options');
    }

    public function test_active_provider_switch_changes_the_binding(): void
    {
        $this->assertInstanceOf(GeminiProvider::class, app(AiEvaluationProvider::class));
        $this->actingAs($this->admin());
        $this->save(['active_provider' => 'fake'])->assertOk();
        $this->assertInstanceOf(FakeAiProvider::class, app(AiEvaluationProvider::class));

        foreach (['openai' => OpenAiProvider::class, 'anthropic' => AnthropicProvider::class, 'openai_compatible' => OpenAiCompatibleProvider::class, 'gemini' => GeminiProvider::class] as $id => $class) {
            $this->save(['active_provider' => $id, 'providers' => [$id => ['api_key' => 'KEY-'.$id.'-1234', 'model' => 'db-model', 'base_url' => 'https://llm.example.com/v1']]])->assertOk();
            $provider = app(AiEvaluationProvider::class);
            $this->assertInstanceOf($class, $provider);
            $this->assertSame($id, $provider->name());
            $this->assertTrue($provider->isConfigured());
            $this->assertSame('db-model', $provider->model());
        }

        $this->save(['fallback_provider' => 'openai'])->assertOk();
        $this->assertInstanceOf(FallbackAiProvider::class, app(AiEvaluationProvider::class));
    }

    /** @return array<string, array{0: string, 1: callable, 2: callable}> */
    public static function vendors(): array
    {
        return [
            'gemini' => ['gemini', fn ($text) => ['candidates' => [['content' => ['parts' => [['text' => $text]]]]]], fn ($r) => $r->hasHeader('x-goog-api-key', 'KEY-gemini-1234') && str_contains($r->url(), '/models/m1:generateContent') && substr_count($r['contents'][0]['parts'][0]['text'], '</essay>') === 1],
            'openai' => ['openai', fn ($text) => ['choices' => [['message' => ['content' => $text], 'finish_reason' => 'stop']]], fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-openai-1234') && $r->url() === 'https://llm.example.com/v1/chat/completions' && $r['model'] === 'm1' && $r['response_format']['type'] === 'json_object' && substr_count($r['messages'][1]['content'], '</essay>') === 1],
            'anthropic' => ['anthropic', fn ($text) => ['content' => [['type' => 'text', 'text' => $text]], 'stop_reason' => 'end_turn'], fn ($r) => $r->hasHeader('x-api-key', 'KEY-anthropic-1234') && $r->hasHeader('anthropic-version') && $r->url() === 'https://llm.example.com/v1/messages' && $r['model'] === 'm1' && is_string($r['system']) && substr_count($r['messages'][0]['content'], '</essay>') === 1],
            'openai_compatible' => ['openai_compatible', fn ($text) => ['choices' => [['message' => ['content' => $text]]]], fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-openai_compatible-1234') && $r->url() === 'https://llm.example.com/v1/chat/completions' && ! isset($r['response_format'])],
        ];
    }

    #[DataProvider('vendors')]
    public function test_each_provider_parses_success_and_maps_failures(string $id, callable $reply, callable $sentOk): void
    {
        $this->actingAs($this->admin());
        $this->save(['active_provider' => $id, 'providers' => [$id => ['api_key' => 'KEY-'.$id.'-1234', 'model' => 'm1', 'base_url' => 'https://llm.example.com/v1']]])->assertOk();
        config(['services.gemini.base_url' => 'https://llm.example.com/v1']);
        $provider = fn () => app(AiSettings::class)->makeProvider($id);

        // Fenced JSON is tolerated.
        $next = fn () => Http::response($reply("```json\n".json_encode(self::RESULT)."\n```"));
        $calls = 0;
        Http::fake(['*' => function () use (&$next, &$calls) {
            $calls++;

            return $next();
        }]);
        $this->assertSame('ok', $provider()->evaluate(self::INPUT)['feedback']);
        Http::assertSent(fn ($r) => $sentOk($r) && ! str_contains($r->url(), 'KEY-'));

        foreach ([[429, 'provider_rate_limited', true], [503, 'provider_unavailable', true], [401, 'provider_rejected', false]] as [$status, $code, $retry]) {
            $next = fn () => Http::response(['error' => 'KEY-'.$id.'-1234'], $status);
            try {
                $provider()->evaluate(self::INPUT);
                $this->fail('expected failure');
            } catch (AiProviderException $e) {
                $this->assertSame([$code, $retry], [$e->errorCode, $e->retryable]);
                $this->assertStringNotContainsString('KEY-', $e->getMessage());
            }
        }

        $next = fn () => Http::response($reply('not json at all'));
        try {
            $provider()->evaluate(self::INPUT);
            $this->fail('expected invalid output');
        } catch (AiProviderException $e) {
            $this->assertSame(['invalid_output', true], [$e->errorCode, $e->retryable]);
        }

        $next = fn () => throw new ConnectionException('timed out');
        try {
            $provider()->evaluate(self::INPUT);
            $this->fail('expected timeout');
        } catch (AiProviderException $e) {
            $this->assertSame('provider_timeout', $e->errorCode);
        }

        // Not configured: nothing is sent.
        $this->save(['active_provider' => null, 'providers' => [$id => ['clear_api_key' => true, 'model' => null, 'base_url' => null]]])->assertOk();
        config(['services.gemini.key' => '', 'services.openai.key' => '', 'services.anthropic.key' => '', 'services.openai_compatible.base_url' => '', 'services.openai_compatible.model' => '']);
        $before = $calls;
        $this->assertFalse($provider()->isConfigured());
        try {
            $provider()->evaluate(self::INPUT);
            $this->fail('expected not configured');
        } catch (AiProviderException $e) {
            $this->assertSame(['provider_not_configured', false], [$e->errorCode, $e->retryable]);
        }
        $this->assertSame($before, $calls);
    }

    public function test_connection_test_per_provider_without_leaking_keys(): void
    {
        Log::spy();
        config(['services.gemini.key' => '']);
        $this->actingAs($this->admin());
        $this->postJson('/api/v1/admin/ai-settings/test')->assertOk()
            ->assertJsonPath('data.ok', false)->assertJsonPath('data.provider', 'gemini')->assertJsonPath('data.error_code', 'provider_not_configured');

        $this->save(['providers' => [
            'gemini' => ['api_key' => self::KEY, 'model' => 'gm'],
            'anthropic' => ['api_key' => self::CLAUDE_KEY, 'model' => 'cm'],
        ]])->assertOk();

        Http::fake(['*' => Http::sequence()
            ->push(['candidates' => [['content' => ['parts' => [['text' => 'OK']]]]]], 200)
            ->push(['error' => 'API key invalid '.self::KEY], 400)
            ->push('', 503)
            ->push('', 429)
            ->pushFailedConnection('timeout')
            ->push(['content' => [['type' => 'text', 'text' => 'OK']]], 200)]);
        $this->postJson('/api/v1/admin/ai-settings/test')->assertOk()->assertJsonPath('data.ok', true)->assertJsonPath('data.error_code', null);
        Http::assertSent(fn ($r) => $r->hasHeader('x-goog-api-key', self::KEY)
            && str_contains($r->url(), 'models/gm:generateContent')
            && ! str_contains($r->url(), 'TESTKEY')
            && $r['contents'][0]['parts'][0]['text'] === 'Reply with the single word OK.');

        $res = $this->postJson('/api/v1/admin/ai-settings/test')->assertOk()->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', 'provider_rejected');
        $this->assertStringNotContainsString('TESTKEY', $res->getContent());
        $this->postJson('/api/v1/admin/ai-settings/test')->assertJsonPath('data.error_code', 'provider_unavailable');
        $this->postJson('/api/v1/admin/ai-settings/test')->assertJsonPath('data.error_code', 'provider_rate_limited');
        $this->postJson('/api/v1/admin/ai-settings/test')->assertJsonPath('data.error_code', 'provider_timeout');

        // A specific provider can be tested without making it active.
        $this->postJson('/api/v1/admin/ai-settings/test', ['provider' => 'anthropic'])->assertOk()
            ->assertJsonPath('data.ok', true)->assertJsonPath('data.provider', 'anthropic');
        Http::assertSent(fn ($r) => $r->hasHeader('x-api-key', self::CLAUDE_KEY) && str_contains($r->url(), '/messages'));

        $this->postJson('/api/v1/admin/ai-settings/test', ['provider' => 'bard'])->assertStatus(422);
        $this->save(['active_provider' => 'fake'])->assertOk();
        $this->postJson('/api/v1/admin/ai-settings/test')->assertOk()->assertJsonPath('data.ok', true);

        Log::shouldNotHaveReceived('error');
    }

    public function test_fallback_provider_is_used_on_retryable_failure_only(): void
    {
        $this->actingAs($this->admin());
        $this->save([
            'active_provider' => 'openai', 'fallback_provider' => 'anthropic',
            'providers' => ['openai' => ['api_key' => self::OPENAI_KEY, 'model' => 'gpt-x'], 'anthropic' => ['api_key' => self::CLAUDE_KEY, 'model' => 'claude-x']],
        ])->assertOk();
        $claude = ['content' => [['type' => 'text', 'text' => json_encode(self::RESULT)]]];

        $openai = 503;
        Http::fake(['*' => function ($r) use (&$openai, $claude) {
            return str_contains($r->url(), 'openai.com') ? Http::response('', $openai) : Http::response($claude);
        }]);
        $provider = app(AiEvaluationProvider::class);
        $this->assertSame('ok', $provider->evaluate(self::INPUT)['feedback']);
        $this->assertSame(['anthropic', 'claude-x'], [$provider->name(), $provider->model()]); // the record shows who answered

        $openai = 401;
        $provider = app(AiEvaluationProvider::class);
        try {
            $provider->evaluate(self::INPUT);
            $this->fail('a rejected key is permanent and is not retried on the second vendor');
        } catch (AiProviderException $e) {
            $this->assertSame('provider_rejected', $e->errorCode);
            $this->assertSame('openai', $provider->name());
        }

        // Primary not configured: straight to the fallback.
        config(['services.openai.key' => '']);
        $this->save(['providers' => ['openai' => ['clear_api_key' => true]]])->assertOk();
        $provider = app(AiEvaluationProvider::class);
        $this->assertTrue($provider->isConfigured());
        $provider->evaluate(self::INPUT);
        $this->assertSame('anthropic', $provider->name());
    }

    public function test_consent_disclosure_names_the_active_providers(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/api/v1/ai-consent')->assertOk()
            ->assertJsonPath('data.providers', [['id' => 'gemini', 'label' => 'Google Gemini']])
            ->assertJsonPath('data.disclosure.en', fn ($t) => str_contains($t, 'Google Gemini') && ! str_contains($t, ':provider'));

        $this->actingAs($this->admin());
        $this->save(['active_provider' => 'anthropic', 'fallback_provider' => 'openai'])->assertOk();
        $this->actingAs($user)->getJson('/api/v1/ai-consent')->assertOk()
            ->assertJsonPath('data.disclosure.vi', fn ($t) => str_contains($t, 'Anthropic Claude / OpenAI') && ! str_contains($t, 'Gemini'))
            ->assertJsonCount(2, 'data.providers');
    }
}
