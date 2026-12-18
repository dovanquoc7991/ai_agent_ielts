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

    private function addKey(string $provider, string $key)
    {
        return $this->postJson("/api/v1/admin/ai-settings/providers/$provider/keys", ['key' => $key]);
    }

    private function removeKey(string $provider, string $id)
    {
        return $this->deleteJson("/api/v1/admin/ai-settings/providers/$provider/keys/$id");
    }

    /** @return list<array{id: string, masked: string}> */
    private function keysOf(string $provider): array
    {
        return $this->provider($this->getJson('/api/v1/admin/ai-settings')->json(), $provider)['keys'];
    }

    private function clearKeys(string $provider): void
    {
        foreach ($this->keysOf($provider) as $key) {
            $this->removeKey($provider, $key['id'])->assertOk();
        }
    }

    public function test_requires_admin(): void
    {
        $id = '11111111-1111-4111-8111-111111111111';
        $this->getJson('/api/v1/admin/ai-settings')->assertStatus(401);
        $this->putJson('/api/v1/admin/ai-settings', [])->assertStatus(401);
        $this->postJson('/api/v1/admin/ai-settings/test', ['prompt' => 'x'])->assertStatus(401);
        $this->addKey('openai', self::OPENAI_KEY)->assertStatus(401);
        $this->removeKey('openai', $id)->assertStatus(401);

        $this->actingAs(User::factory()->create());
        $this->getJson('/api/v1/admin/ai-settings')->assertStatus(403);
        $this->putJson('/api/v1/admin/ai-settings', ['enabled' => false])->assertStatus(403);
        $this->postJson('/api/v1/admin/ai-settings/test', ['prompt' => 'x'])->assertStatus(403);
        $this->addKey('openai', self::OPENAI_KEY)->assertStatus(403);
        $this->removeKey('openai', $id)->assertStatus(403);
        $this->assertSame(0, AppSetting::query()->count());
    }

    private function provider(array $json, string $id): array
    {
        return collect($json['data']['providers'])->firstWhere('id', $id);
    }

    public function test_defaults_come_from_config_and_secret_is_not_returned(): void
    {
        config(['services.gemini.key' => self::KEY, 'services.gemini.model' => 'gemini-2.5-pro', 'exam.writing.ai.monthly_user_limit' => 7]);
        $this->actingAs($this->admin());

        $res = $this->getJson('/api/v1/admin/ai-settings')->assertOk()
            ->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.active_provider', 'gemini')
            ->assertJsonPath('data.monthly_user_limit', 7)
            ->assertJsonStructure(['data' => ['enabled', 'active_provider', 'providers', 'monthly_user_limit', 'monthly_global_cap', 'rate_per_minute']]);
        $json = $res->json();
        foreach (['fallback_provider', 'overridden', 'timeout', 'connect_timeout', 'provider_options'] as $gone) {
            $this->assertArrayNotHasKey($gone, $json['data']);
        }
        $this->assertSame(['gemini', 'openai', 'anthropic', 'openai_compatible'], array_column($json['data']['providers'], 'id'));

        $gemini = $this->provider($json, 'gemini');
        $this->assertSame(['id', 'label', 'keys', 'key_count', 'source', 'model', 'models', 'base_url', 'custom_model'], array_keys($gemini));
        $this->assertSame([[], 1, 'environment'], [$gemini['keys'], $gemini['key_count'], $gemini['source']]); // the .env key is counted, never listed or masked
        $this->assertSame([[], 0, 'none'], [$this->provider($json, 'openai')['keys'], $this->provider($json, 'openai')['key_count'], $this->provider($json, 'openai')['source']]);
        $this->assertSame('gemini-2.5-pro', $gemini['model']);
        $this->assertNull($gemini['base_url']);
        $this->assertFalse($gemini['custom_model']);
        $this->assertContains('gemini-2.5-flash', array_column($gemini['models'], 'id'));
        $compatible = $this->provider($json, 'openai_compatible');
        $this->assertTrue($compatible['custom_model']);
        $this->assertSame([], $compatible['models']);
        $this->assertNull($compatible['base_url']);
        $this->assertStringNotContainsString(self::KEY, $res->getContent());
    }

    public function test_every_catalog_model_is_unique_and_the_config_defaults_are_listed(): void
    {
        $settings = app(AiSettings::class);
        foreach (['gemini', 'openai', 'anthropic'] as $id) {
            $ids = $settings->modelIds($id);
            $this->assertGreaterThanOrEqual(3, count($ids));
            $this->assertSame($ids, array_values(array_unique($ids)));
            $this->assertContains(config("services.$id.model"), $ids);
        }
    }

    public function test_update_stores_per_provider_values_encrypted_and_audits_without_secrets(): void
    {
        config(['exam.writing.ai.monthly_user_limit' => 7]);
        $this->actingAs($this->admin());

        $res = $this->save([
            'active_provider' => 'openai', 'enabled' => false, 'monthly_user_limit' => 3, 'rate_per_minute' => 9,
            'providers' => [
                'gemini' => ['model' => 'gemini-2.5-pro'],
                'openai' => ['model' => 'gpt-4.1'],
                'anthropic' => ['model' => 'claude-haiku-4-5'],
                'openai_compatible' => ['model' => 'meta-llama/Llama-3-70b', 'base_url' => 'https://llm.example.com/v1'],
            ],
        ])->assertOk()
            ->assertJsonPath('data.active_provider', 'openai')
            ->assertJsonPath('data.enabled', false)
            ->assertJsonPath('data.rate_per_minute', 9);
        $openai = $this->provider($res->json(), 'openai');
        $this->assertSame('gpt-4.1', $openai['model']);
        $compatible = $this->provider($res->json(), 'openai_compatible');
        $this->assertSame(['meta-llama/Llama-3-70b', 'https://llm.example.com/v1'], [$compatible['model'], $compatible['base_url']]);
        $this->assertSame('gpt-4.1', DB::table('app_settings')->where('key', 'ai.openai.model')->value('value'));

        $audit = AuditLog::query()->where('action', 'ai_settings.updated')->firstOrFail();
        $this->assertSame('gpt-4.1', $audit->after['changes']['openai.model']);
        $this->assertSame(3, $audit->after['changes']['monthly_user_limit']);
        $this->assertArrayNotHasKey('openai.key', $audit->after['changes']);
    }

    public function test_put_ignores_the_removed_key_fields(): void
    {
        $this->actingAs($this->admin());
        $this->save(['providers' => ['openai' => ['api_key' => self::OPENAI_KEY, 'clear_api_key' => true]]])->assertOk();
        $this->assertSame(0, AppSetting::query()->count());
    }

    public function test_model_and_limit_can_be_reset_to_the_default(): void
    {
        config(['exam.writing.ai.monthly_user_limit' => 7]);
        $this->actingAs($this->admin());
        $this->save(['monthly_user_limit' => 3, 'providers' => ['openai' => ['model' => 'gpt-4.1']]])->assertOk();
        $this->addKey('openai', self::OPENAI_KEY)->assertOk();

        $res = $this->save(['monthly_user_limit' => null, 'providers' => ['openai' => ['model' => null]]])
            ->assertOk()->assertJsonPath('data.monthly_user_limit', 7);
        $this->assertSame('gpt-4o-mini', $this->provider($res->json(), 'openai')['model']);
        $this->assertCount(1, $this->provider($res->json(), 'openai')['keys']); // keys are untouched by PUT
    }

    public function test_add_and_remove_keys_returns_the_get_shape_stores_encrypted_and_masks(): void
    {
        config(['services.openai.key' => '', 'services.gemini.key' => '']);
        Log::spy();
        $this->actingAs($this->admin());

        $res = $this->addKey('openai', self::OPENAI_KEY)->assertOk();
        $this->assertSame($this->getJson('/api/v1/admin/ai-settings')->json(), $res->json());
        $openai = $this->provider($res->json(), 'openai');
        $this->assertSame(['website', 1], [$openai['source'], $openai['key_count']]);
        $this->assertMatchesRegularExpression('/^[0-9a-f-]{36}$/', $openai['keys'][0]['id']);
        $this->assertSame(str_repeat('*', strlen(self::OPENAI_KEY) - 4).'9876', $openai['keys'][0]['masked']);

        $this->addKey('openai', '  '.self::KEY."\n")->assertOk(); // trimmed
        $this->addKey('openai', 'abc12')->assertOk();
        $keys = $this->keysOf('openai');
        $this->assertCount(3, $keys);
        $this->assertSame('*****', $keys[2]['masked']); // shorter than 8: only stars
        $this->assertSame(['openai' => 3], ['openai' => $this->provider($this->getJson('/api/v1/admin/ai-settings')->json(), 'openai')['key_count']]);

        // Duplicate (also after trimming) is ignored, not stored twice and not audited again.
        $this->addKey('openai', self::OPENAI_KEY)->assertOk();
        $this->addKey('openai', '  '.self::KEY.' ')->assertOk();
        $this->assertCount(3, $this->keysOf('openai'));
        $this->assertSame(3, AuditLog::query()->where('action', 'ai_settings.key_added')->count());

        // One encrypted row per provider.
        $row = DB::table('app_settings')->where('key', 'ai.openai.api_keys')->first();
        $this->assertSame(1, (int) $row->is_secret);
        foreach (['OPENAISECRET', 'TESTKEY', 'abc12'] as $marker) {
            $this->assertStringNotContainsString($marker, $row->value);
        }
        $this->assertSame([self::OPENAI_KEY, self::KEY, 'abc12'], app(AiSettings::class)->apiKeys('openai'));

        // Remove one.
        $res = $this->removeKey('openai', $keys[1]['id'])->assertOk();
        $this->assertSame([$keys[0]['id'], $keys[2]['id']], array_column($this->provider($res->json(), 'openai')['keys'], 'id'));
        $this->removeKey('openai', $keys[1]['id'])->assertStatus(404);
        $this->removeKey('openai', '00000000-0000-4000-8000-000000000000')->assertStatus(404);
        $this->removeKey('bard', $keys[0]['id'])->assertStatus(404);
        $this->addKey('bard', self::OPENAI_KEY)->assertStatus(404);

        // Removing the last ones deletes the row; the .env key (none here) applies again.
        $this->clearKeys('openai');
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.openai.api_keys']);
        $this->assertSame('none', $this->provider($this->getJson('/api/v1/admin/ai-settings')->json(), 'openai')['source']);

        // Secrets never reach responses, audit rows or logs.
        $this->assertStringNotContainsString('OPENAISECRET', $res->getContent());
        $audits = AuditLog::query()->whereIn('action', ['ai_settings.key_added', 'ai_settings.key_removed'])->orderBy('id')->get();
        $this->assertCount(3 + 3, $audits);
        $this->assertSame('openai', $audits[0]->after['provider']);
        $this->assertSame(1, $audits[0]->after['keys_total']);
        $json = json_encode($audits->map->getAttributes());
        foreach (['OPENAISECRET', 'TESTKEY', 'abc12', 'sk-proj'] as $marker) {
            $this->assertStringNotContainsString($marker, $json);
        }
        Log::shouldNotHaveReceived('error');
        Log::shouldNotHaveReceived('warning');
    }

    public function test_keys_are_per_provider_and_the_env_key_is_only_a_fallback(): void
    {
        config(['services.gemini.key' => 'ENV-GEMINI-KEY-0001', 'services.openai.key' => '']);
        $this->actingAs($this->admin());
        $this->assertSame(['ENV-GEMINI-KEY-0001'], app(AiSettings::class)->apiKeys('gemini'));

        $this->addKey('gemini', self::KEY)->assertOk();
        $this->addKey('anthropic', self::CLAUDE_KEY)->assertOk();
        $this->assertSame([self::KEY], app(AiSettings::class)->apiKeys('gemini')); // website keys win over .env
        $this->assertSame([self::CLAUDE_KEY], app(AiSettings::class)->apiKeys('anthropic'));
        $this->assertSame([], app(AiSettings::class)->apiKeys('openai'));

        $this->clearKeys('gemini');
        $gemini = $this->provider($this->getJson('/api/v1/admin/ai-settings')->json(), 'gemini');
        $this->assertSame(['environment', 1, []], [$gemini['source'], $gemini['key_count'], $gemini['keys']]);
        $this->assertSame(['ENV-GEMINI-KEY-0001'], app(AiSettings::class)->apiKeys('gemini'));
    }

    public function test_key_validation_and_limit(): void
    {
        $this->actingAs($this->admin());
        foreach ([[], ['key' => ''], ['key' => '   '], ['key' => 'has space'], ['key' => "tab\tkey"], ['key' => "nul\x00key"], ['key' => str_repeat('a', 4097)], ['key' => ['x']]] as $body) {
            $this->postJson('/api/v1/admin/ai-settings/providers/openai/keys', $body)->assertStatus(422)->assertJsonValidationErrors(['key']);
        }
        $this->assertSame(0, AppSetting::query()->count());
        $this->addKey('openai', str_repeat('a', 4096))->assertOk(); // the maximum

        for ($i = 2; $i <= AiSettings::MAX_KEYS; $i++) {
            $this->addKey('openai', "key-number-$i")->assertOk();
        }
        $this->assertCount(10, $this->keysOf('openai'));
        $this->addKey('openai', 'one-too-many-1')->assertStatus(422)->assertJsonValidationErrors(['key']);
        $this->addKey('openai', 'key-number-3')->assertOk(); // a duplicate at the limit is still just ignored
        $this->assertCount(10, $this->keysOf('openai'));
        $this->addKey('gemini', 'one-too-many-1')->assertOk(); // the limit is per provider
    }

    public function test_a_legacy_single_key_works_counts_as_the_first_key_and_migrates_lazily(): void
    {
        config(['services.gemini.key' => '']);
        foreach (['provider' => ['fake', false], 'gemini_api_key' => [self::KEY, true], 'gemini_model' => ['legacy-model', false], 'gemini_timeout' => ['33', false]] as $name => [$value, $secret]) {
            $row = new AppSetting(['key' => 'ai.'.$name, 'is_secret' => $secret]);
            $row->setPlain($value);
            $row->save();
        }
        $this->actingAs($this->admin());

        $res = $this->getJson('/api/v1/admin/ai-settings')->assertOk()->assertJsonPath('data.active_provider', 'fake');
        $gemini = $this->provider($res->json(), 'gemini');
        $this->assertSame(['website', 1, 'legacy-model'], [$gemini['source'], $gemini['key_count'], $gemini['model']]); // a saved model outside the catalog is still shown and used
        $this->assertSame(str_repeat('*', strlen(self::KEY) - 4).'WXYZ', $gemini['keys'][0]['masked']);
        $this->assertStringNotContainsString(self::KEY, $res->getContent());
        $this->assertSame([self::KEY], app(AiSettings::class)->apiKeys('gemini'));
        $legacyId = $gemini['keys'][0]['id'];

        // The first add moves the legacy key into the list (same id) and deletes the old rows.
        $this->addKey('gemini', 'NEWKEY12345678')->assertOk();
        $keys = $this->keysOf('gemini');
        $this->assertSame($legacyId, $keys[0]['id']);
        $this->assertCount(2, $keys);
        $this->assertSame([self::KEY, 'NEWKEY12345678'], app(AiSettings::class)->apiKeys('gemini'));
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.gemini_api_key']);
        $this->assertDatabaseHas('app_settings', ['key' => 'ai.gemini.api_keys']);

        $this->clearKeys('gemini');
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.gemini.api_keys']);
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.gemini.api_key']);
    }

    public function test_removing_a_legacy_single_key_by_its_id(): void
    {
        config(['services.openai.key' => '']);
        $row = new AppSetting(['key' => 'ai.openai.api_key', 'is_secret' => true]);
        $row->setPlain(self::OPENAI_KEY);
        $row->save();
        $this->actingAs($this->admin());

        $id = $this->keysOf('openai')[0]['id'];
        $this->removeKey('openai', $id)->assertOk();
        $this->assertDatabaseMissing('app_settings', ['key' => 'ai.openai.api_key']);
        $this->assertSame([], app(AiSettings::class)->apiKeys('openai'));
    }

    public function test_validation(): void
    {
        $this->actingAs($this->admin());
        $this->save([
            'enabled' => 'maybe', 'active_provider' => 'bard', 'monthly_user_limit' => -1, 'monthly_global_cap' => 'x', 'rate_per_minute' => 0,
            'providers' => [
                'gemini' => ['model' => 'gpt 4o'],
                'openai' => ['model' => 'bad model!'],
                'anthropic' => ['model' => str_repeat('a', 101)],
                'openai_compatible' => ['model' => 'bad model!', 'base_url' => 'http://api.example.com'],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors([
            'enabled', 'active_provider', 'monthly_user_limit', 'monthly_global_cap', 'rate_per_minute',
            'providers.gemini.model', 'providers.openai.model', 'providers.anthropic.model',
            'providers.openai_compatible.model', 'providers.openai_compatible.base_url',
        ]);
        $this->assertSame(0, AppSetting::query()->count());
    }

    public function test_removed_settings_and_base_url_of_catalog_providers_are_ignored(): void
    {
        $this->actingAs($this->admin());
        $this->save(['fallback_provider' => 'openai', 'timeout' => 30, 'connect_timeout' => 5, 'providers' => ['openai' => ['base_url' => 'https://evil.example.com/v1']]])->assertOk();
        $this->assertSame(0, AppSetting::query()->count());
    }

    public function test_compatible_provider_takes_a_free_text_model_and_needs_a_base_url_to_be_active(): void
    {
        config(['services.openai_compatible.base_url' => '']);
        $this->actingAs($this->admin());

        $this->save(['active_provider' => 'openai_compatible'])->assertStatus(422)->assertJsonValidationErrors(['providers.openai_compatible.base_url']);
        $this->save(['active_provider' => 'openai_compatible', 'providers' => ['openai_compatible' => ['model' => 'any/Model-1:7b', 'base_url' => 'https://llm.example.com/v1']]])->assertOk();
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
        $this->runTest('openai_compatible', 'hello')->assertJsonPath('data.error_code', 'provider_rejected');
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
        $this->postJson('/api/v1/admin/ai-settings/test', ['provider' => 'fake', 'prompt' => 'hi'])->assertStatus(422)->assertJsonValidationErrors(['provider']);
        $this->getJson('/api/v1/admin/ai-settings')->assertOk()->assertJsonCount(4, 'data.providers');
    }

    public function test_active_provider_switch_changes_the_binding(): void
    {
        $this->assertInstanceOf(GeminiProvider::class, app(AiEvaluationProvider::class));
        $this->actingAs($this->admin());
        $this->save(['active_provider' => 'fake'])->assertOk();
        $this->assertInstanceOf(FakeAiProvider::class, app(AiEvaluationProvider::class));

        foreach (['openai' => [OpenAiProvider::class, 'gpt-4o'], 'anthropic' => [AnthropicProvider::class, 'claude-opus-4-5'], 'openai_compatible' => [OpenAiCompatibleProvider::class, 'db-model'], 'gemini' => [GeminiProvider::class, 'gemini-2.5-pro']] as $id => [$class, $model]) {
            $provider = ['model' => $model];
            if ($id === 'openai_compatible') {
                $provider['base_url'] = 'https://llm.example.com/v1';
            }
            $this->addKey($id, 'KEY-'.$id.'-1234')->assertOk();
            $this->save(['active_provider' => $id, 'providers' => [$id => $provider]])->assertOk();
            $impl = app(AiEvaluationProvider::class);
            $this->assertInstanceOf($class, $impl);
            $this->assertSame($id, $impl->name());
            $this->assertTrue($impl->isConfigured());
            $this->assertSame($model, $impl->model());
        }
    }

    private function runTest(?string $provider, string $prompt, ?string $model = null)
    {
        return $this->postJson('/api/v1/admin/ai-settings/test', array_filter(['provider' => $provider, 'model' => $model, 'prompt' => $prompt], fn ($v) => $v !== null));
    }

    /** Configures a provider with a known base URL and returns the model that was saved. */
    private function setUpProvider(string $id): string
    {
        $model = ['gemini' => 'gemini-2.5-flash', 'openai' => 'gpt-4o-mini', 'anthropic' => 'claude-haiku-4-5', 'openai_compatible' => 'm1'][$id];
        config(['services.gemini.base_url' => 'https://llm.example.com/v1', 'services.openai.base_url' => 'https://llm.example.com/v1', 'services.anthropic.base_url' => 'https://llm.example.com/v1']);
        $provider = ['model' => $model];
        if ($id === 'openai_compatible') {
            $provider['base_url'] = 'https://llm.example.com/v1';
        }
        $this->addKey($id, 'KEY-'.$id.'-1234')->assertOk();
        $this->save(['active_provider' => $id, 'providers' => [$id => $provider]])->assertOk();

        return $model;
    }

    /** @return array<string, array{0: string, 1: callable, 2: callable, 3: callable}> id, reply builder, evaluate-request check, generate-request check */
    public static function vendors(): array
    {
        return [
            'gemini' => ['gemini', fn ($text) => ['candidates' => [['content' => ['parts' => [['text' => $text]]]]]],
                fn ($r) => $r->hasHeader('x-goog-api-key', 'KEY-gemini-1234') && str_contains($r->url(), '/models/gemini-2.5-flash:generateContent') && substr_count($r['contents'][0]['parts'][0]['text'], '</essay>') === 1,
                fn ($r) => $r->hasHeader('x-goog-api-key', 'KEY-gemini-1234') && str_contains($r->url(), '/models/gemini-2.5-flash:generateContent') && ! str_contains($r->url(), 'KEY-') && $r['contents'][0]['parts'][0]['text'] === 'my prompt' && $r['generationConfig']['maxOutputTokens'] === 512 && ! isset($r['generationConfig']['responseSchema'])],
            'openai' => ['openai', fn ($text) => ['choices' => [['message' => ['content' => $text], 'finish_reason' => 'stop']]],
                fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-openai-1234') && $r->url() === 'https://llm.example.com/v1/chat/completions' && $r['model'] === 'gpt-4o-mini' && $r['response_format']['type'] === 'json_object' && substr_count($r['messages'][1]['content'], '</essay>') === 1,
                fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-openai-1234') && $r->url() === 'https://llm.example.com/v1/chat/completions' && $r['model'] === 'gpt-4o-mini' && $r['messages'] === [['role' => 'user', 'content' => 'my prompt']] && $r['max_completion_tokens'] === 512 && ! isset($r['response_format'])],
            'anthropic' => ['anthropic', fn ($text) => ['content' => [['type' => 'text', 'text' => $text]], 'stop_reason' => 'end_turn'],
                fn ($r) => $r->hasHeader('x-api-key', 'KEY-anthropic-1234') && $r->hasHeader('anthropic-version') && $r->url() === 'https://llm.example.com/v1/messages' && $r['model'] === 'claude-haiku-4-5' && is_string($r['system']) && substr_count($r['messages'][0]['content'], '</essay>') === 1,
                fn ($r) => $r->hasHeader('x-api-key', 'KEY-anthropic-1234') && $r->url() === 'https://llm.example.com/v1/messages' && $r['model'] === 'claude-haiku-4-5' && $r['messages'] === [['role' => 'user', 'content' => 'my prompt']] && $r['max_tokens'] === 512 && ! isset($r['system'])],
            'openai_compatible' => ['openai_compatible', fn ($text) => ['choices' => [['message' => ['content' => $text]]]],
                fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-openai_compatible-1234') && $r->url() === 'https://llm.example.com/v1/chat/completions' && ! isset($r['response_format']),
                fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-openai_compatible-1234') && $r->url() === 'https://llm.example.com/v1/chat/completions' && $r['model'] === 'm1' && $r['max_tokens'] === 512 && ! isset($r['response_format'], $r['max_completion_tokens'])],
        ];
    }

    #[DataProvider('vendors')]
    public function test_each_provider_parses_evaluation_success_and_maps_failures(string $id, callable $reply, callable $sentOk, callable $generateOk): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider($id);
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

        foreach ([['cURL error 28: Operation timed out after 30001 milliseconds', 'provider_timeout'], ['cURL error 60: SSL certificate problem: unable to get local issuer certificate', 'provider_connection_failed'], ['cURL error 6: Could not resolve host: llm.example.com', 'provider_connection_failed'], ['cURL error 7: Failed to connect', 'provider_connection_failed']] as [$message, $code]) {
            $next = fn () => throw new ConnectionException($message);
            try {
                $provider()->evaluate(self::INPUT);
                $this->fail('expected a connection error');
            } catch (AiProviderException $e) {
                $this->assertSame([$code, true], [$e->errorCode, $e->retryable]);
                $this->assertStringNotContainsString('KEY-', $e->getMessage());
            }
        }

        // Not configured: nothing is sent.
        $this->clearKeys($id);
        $this->save(['active_provider' => null, 'providers' => [$id => ['model' => null] + ($id === 'openai_compatible' ? ['base_url' => null] : [])]])->assertOk();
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

    #[DataProvider('vendors')]
    public function test_playground_generates_text_per_provider_and_maps_failures(string $id, callable $reply, callable $sentOk, callable $generateOk): void
    {
        Log::spy();
        $this->actingAs($this->admin());
        $model = $this->setUpProvider($id);

        $next = fn () => Http::response($reply('Hello from the model'));
        Http::fake(['*' => function () use (&$next) {
            return $next();
        }]);
        $res = $this->runTest($id, 'my prompt')->assertOk()
            ->assertJsonPath('data.ok', true)->assertJsonPath('data.provider', $id)->assertJsonPath('data.model', $model)
            ->assertJsonPath('data.response_text', 'Hello from the model')->assertJsonPath('data.error_code', null);
        $this->assertIsInt($res->json('data.latency_ms'));
        Http::assertSent($generateOk);
        $this->assertStringNotContainsString('KEY-', $res->getContent());

        // Long replies are truncated to 4000 characters.
        $next = fn () => Http::response($reply(str_repeat('é', 5000)));
        $this->assertSame(4000, mb_strlen($this->runTest($id, 'my prompt')->json('data.response_text')));

        foreach ([[429, 'provider_rate_limited'], [503, 'provider_unavailable'], [401, 'provider_rejected']] as [$status, $code]) {
            $next = fn () => Http::response(['error' => 'KEY-'.$id.'-1234 my prompt'], $status);
            $res = $this->runTest($id, 'my prompt')->assertOk()->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', $code)->assertJsonPath('data.response_text', null);
            $this->assertStringNotContainsString('KEY-', $res->getContent());
        }
        $next = fn () => throw new ConnectionException('timed out');
        $this->runTest($id, 'my prompt')->assertJsonPath('data.error_code', 'provider_timeout');
        $next = fn () => throw new ConnectionException('cURL error 60: SSL certificate problem: unable to get local issuer certificate');
        $this->runTest($id, 'my prompt')->assertJsonPath('data.error_code', 'provider_connection_failed');
        $next = fn () => Http::response(['unexpected' => true]);
        $this->runTest($id, 'my prompt')->assertJsonPath('data.error_code', 'invalid_output');

        // The audit trail records that a test ran (provider/model only).
        $audit = AuditLog::query()->where('action', 'ai_settings.tested')->latest('id')->firstOrFail();
        $json = json_encode($audit->getAttributes());
        $this->assertSame([$id, $model], [$audit->after['provider'], $audit->after['model']]);
        $this->assertStringNotContainsString('my prompt', $json);
        $this->assertStringNotContainsString('KEY-', $json);
        Log::shouldNotHaveReceived('error');
        Log::shouldNotHaveReceived('warning');

        // Not configured: nothing is sent.
        $this->clearKeys($id);
        $this->save(['active_provider' => null, 'providers' => [$id => ['model' => null] + ($id === 'openai_compatible' ? ['base_url' => null] : [])]])->assertOk();
        config(['services.gemini.key' => '', 'services.openai.key' => '', 'services.anthropic.key' => '', 'services.openai_compatible.base_url' => '', 'services.openai_compatible.model' => '']);
        Http::fake();
        $this->runTest($id, 'my prompt', $id === 'openai_compatible' ? 'm1' : null)->assertOk()
            ->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', 'provider_not_configured');
        Http::assertNothingSent();
    }

    public function test_playground_blocked_content_and_model_override_use_the_saved_key(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('anthropic');
        Http::fake(['*' => Http::sequence()
            ->push(['content' => [], 'stop_reason' => 'refusal'], 200)
            ->push(['content' => [['type' => 'text', 'text' => 'ok']]], 200)]);

        $this->runTest(null, 'x')->assertJsonPath('data.provider', 'anthropic')->assertJsonPath('data.error_code', 'provider_blocked');
        // A catalog model that is not saved yet is tested with the saved key.
        $this->runTest('anthropic', 'x', 'claude-opus-4-5')->assertOk()->assertJsonPath('data.ok', true)->assertJsonPath('data.model', 'claude-opus-4-5');
        Http::assertSent(fn ($r) => $r['model'] === 'claude-opus-4-5' && $r->hasHeader('x-api-key', 'KEY-anthropic-1234'));
        $this->assertSame('claude-haiku-4-5', app(AiSettings::class)->provider('anthropic', 'model')); // not saved by the test
    }

    public function test_playground_validation_and_fake_provider(): void
    {
        $this->actingAs($this->admin());
        Http::fake();
        $this->postJson('/api/v1/admin/ai-settings/test', [])->assertStatus(422)->assertJsonValidationErrors(['prompt']);
        $this->runTest(null, str_repeat('a', 2001))->assertStatus(422)->assertJsonValidationErrors(['prompt']);
        $this->runTest('bard', 'x')->assertStatus(422)->assertJsonValidationErrors(['provider']);
        $this->runTest('openai', 'x', 'gpt 4o')->assertStatus(422)->assertJsonValidationErrors(['model']);
        $this->runTest('openai_compatible', 'x', 'bad model!')->assertStatus(422)->assertJsonValidationErrors(['model']);
        $this->runTest(null, str_repeat('a', 2000), 'gemini-2.5-pro')->assertOk()->assertJsonPath('data.error_code', 'provider_not_configured'); // default provider = gemini, no key in tests
        Http::assertNothingSent();

        $this->save(['active_provider' => 'fake'])->assertOk();
        $this->runTest(null, 'hi')->assertOk()->assertJsonPath('data.ok', true)->assertJsonPath('data.provider', 'fake')
            ->assertJsonPath('data.model', 'fake-1')->assertJsonPath('data.error_code', null);
        $this->assertIsString($this->runTest(null, 'hi')->json('data.response_text'));
        Http::assertNothingSent();
    }

    public function test_pasted_key_is_trimmed_and_may_contain_dots_and_other_printable_characters(): void
    {
        $this->actingAs($this->admin());
        $this->addKey('openai', "  sk-proj.AbC_123~x+y=\n")->assertOk();
        $this->assertSame(['sk-proj.AbC_123~x+y='], app(AiSettings::class)->apiKeys('openai'));

        $this->addKey('openai', " \n ")->assertStatus(422)->assertJsonValidationErrors(['key']);
        $this->addKey('openai', 'has inner space 1234')->assertStatus(422)->assertJsonValidationErrors(['key']);
        $this->assertSame(['sk-proj.AbC_123~x+y='], app(AiSettings::class)->apiKeys('openai'));
    }

    public function test_keys_rotate_on_rejected_rate_limited_unavailable_and_timeout_and_the_last_error_wins(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai');
        $this->addKey('openai', 'KEY-second-0002')->assertOk();
        $this->addKey('openai', 'KEY-third-0003')->assertOk();
        $ok = ['choices' => [['message' => ['content' => 'Hello'], 'finish_reason' => 'stop']]];

        // One fake for the whole test (fakes stack); `$answer` decides per call and `$seen` records the key of each call.
        $seen = [];
        $answer = fn (int $n) => Http::response($ok);
        Http::fake(['*' => function ($request) use (&$seen, &$answer) {
            $seen[] = $request->header('Authorization')[0];

            return $answer(count($seen));
        }]);
        $first = 'Bearer KEY-openai-1234';
        $second = 'Bearer KEY-second-0002';
        $third = 'Bearer KEY-third-0003';

        // Each failing first key moves on to the next one; the second key answers.
        foreach ([[401, 'x'], [403, 'x'], [429, 'x'], [503, 'x'], [0, 'cURL error 28: Operation timed out after 30001 milliseconds']] as [$status, $message]) {
            $seen = [];
            $answer = fn (int $n) => $n > 1 ? Http::response($ok) : ($status === 0 ? throw new ConnectionException($message) : Http::response(['error' => 'KEY-openai-1234'], $status));
            $this->runTest('openai', 'hi')->assertOk()->assertJsonPath('data.ok', true)->assertJsonPath('data.response_text', 'Hello');
            $this->assertSame([$first, $second], $seen);
        }

        // Evaluation rotates too.
        $seen = [];
        $answer = fn (int $n) => $n < 3 ? Http::response('x', 401) : Http::response(['choices' => [['message' => ['content' => json_encode(self::RESULT)]]]]);
        $this->assertSame('ok', app(AiSettings::class)->makeProvider('openai')->evaluate(self::INPUT)['feedback']);
        $this->assertSame([$first, $second, $third], $seen);

        // All keys fail: every key was tried once and the LAST error is reported.
        $seen = [];
        $answer = fn (int $n) => Http::response(['error' => 'KEY-openai-1234'], [401, 429, 503][($n - 1) % 3]);
        $res = $this->runTest('openai', 'hi')->assertOk()->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', 'provider_unavailable');
        $this->assertSame([$first, $second, $third], $seen);
        $this->assertStringNotContainsString('KEY-', $res->getContent());
        $seen = [];
        try {
            app(AiSettings::class)->makeProvider('openai')->evaluate(self::INPUT);
            $this->fail('expected failure');
        } catch (AiProviderException $e) {
            $this->assertSame(['provider_unavailable', true], [$e->errorCode, $e->retryable]);
        }
        $this->assertCount(3, $seen);

        // Other failures are not about the key: no rotation.
        $seen = [];
        $answer = fn (int $n) => throw new ConnectionException('cURL error 60: SSL certificate problem');
        $this->runTest('openai', 'hi')->assertJsonPath('data.error_code', 'provider_connection_failed');
        $this->assertSame([$first], $seen);
    }

    public function test_live_model_list_rotates_keys(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('gemini');
        $this->addKey('gemini', 'KEY-gemini-second')->assertOk();
        $accept = true;
        Http::fake(['*' => function ($request) use (&$accept) {
            return $accept && $request->hasHeader('x-goog-api-key', 'KEY-gemini-second')
                ? Http::response(['models' => [['name' => 'models/gemini-x', 'supportedGenerationMethods' => ['generateContent']]]])
                : Http::response('x', 401);
        }]);

        $this->models('gemini')->assertOk()->assertJsonPath('data.source', 'provider')->assertJsonPath('data.models', [['id' => 'gemini-x', 'label' => 'gemini-x']]);

        $accept = false;
        $this->models('gemini')->assertOk()->assertJsonPath('data.source', 'catalog')->assertJsonPath('data.error_code', 'provider_rejected');
    }

    public function test_legacy_single_key_is_used_for_provider_calls(): void
    {
        config(['services.openai.base_url' => 'https://llm.example.com/v1']);
        $row = new AppSetting(['key' => 'ai.openai.api_key', 'is_secret' => true]);
        $row->setPlain('KEY-legacy-0001');
        $row->save();
        $this->actingAs($this->admin());
        Http::fake(['*' => Http::response(['choices' => [['message' => ['content' => 'Hello']]]])]);

        $this->runTest('openai', 'hi')->assertOk()->assertJsonPath('data.ok', true);
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-legacy-0001'));
    }

    public function test_an_environment_key_is_used_when_no_website_key_exists(): void
    {
        config(['services.openai.base_url' => 'https://llm.example.com/v1', 'services.openai.key' => 'KEY-env-0001']);
        $this->actingAs($this->admin());
        Http::fake(['*' => Http::response(['choices' => [['message' => ['content' => 'Hello']]]])]);

        $this->runTest('openai', 'hi')->assertOk()->assertJsonPath('data.ok', true);
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer KEY-env-0001'));
    }

    public function test_any_well_formed_model_id_is_accepted_for_every_provider(): void
    {
        $this->actingAs($this->admin());
        $this->save(['providers' => ['gemini' => ['model' => 'gemini-3-pro-preview'], 'openai' => ['model' => 'o3-mini'], 'anthropic' => ['model' => 'claude-x-9']]])->assertOk();
        $this->assertSame('o3-mini', app(AiSettings::class)->provider('openai', 'model'));
    }

    private function models(?string $provider = null)
    {
        return $this->postJson('/api/v1/admin/ai-settings/models', $provider === null ? [] : ['provider' => $provider]);
    }

    public function test_models_endpoint_requires_admin_and_validates_provider(): void
    {
        $this->models()->assertStatus(401);
        $this->actingAs(User::factory()->create());
        $this->models()->assertStatus(403);
        $this->actingAs($this->admin());
        $this->models('bard')->assertStatus(422)->assertJsonValidationErrors(['provider']);
    }

    public function test_models_gemini_pages_filters_and_strips_prefix(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('gemini');
        Http::fake(['*' => Http::sequence()
            ->push(['models' => [
                ['name' => 'models/gemini-2.5-pro', 'supportedGenerationMethods' => ['generateContent']],
                ['name' => 'models/embedding-001', 'supportedGenerationMethods' => ['embedContent']],
            ], 'nextPageToken' => 'T2'], 200)
            ->push(['models' => [['name' => 'models/gemini-2.5-flash', 'supportedGenerationMethods' => ['generateContent', 'countTokens']]]], 200)]);

        $res = $this->models()->assertOk()
            ->assertJsonPath('data.provider', 'gemini')->assertJsonPath('data.source', 'provider')->assertJsonPath('data.error_code', null)
            ->assertJsonPath('data.models', [['id' => 'gemini-2.5-flash', 'label' => 'gemini-2.5-flash'], ['id' => 'gemini-2.5-pro', 'label' => 'gemini-2.5-pro']]);
        $this->assertStringNotContainsString('KEY-', $res->getContent());
        Http::assertSentCount(2);
        Http::assertSent(fn ($r) => $r->method() === 'GET' && str_starts_with($r->url(), 'https://llm.example.com/v1/models') && $r->hasHeader('x-goog-api-key', 'KEY-gemini-1234') && ! str_contains($r->url(), 'KEY-'));
        Http::assertSent(fn ($r) => str_contains($r->url(), 'pageToken=T2'));
    }

    public function test_models_openai_anthropic_and_compatible_use_their_list_endpoint_sorted_and_capped(): void
    {
        $this->actingAs($this->admin());
        foreach (['openai', 'anthropic', 'openai_compatible'] as $id) {
            $this->setUpProvider($id);
            $ids = array_map(fn ($i) => sprintf('m-%03d', $i), range(250, 1));
            Http::fake(['*' => Http::response(['data' => array_merge(array_map(fn ($i) => ['id' => $i], $ids), [['id' => 'bad id!']])])]);
            $res = $this->models($id)->assertOk()->assertJsonPath('data.source', 'provider');
            $models = $res->json('data.models');
            $this->assertCount(200, $models);
            $this->assertSame('m-001', $models[0]['id']);
            Http::assertSent(fn ($r) => $r->method() === 'GET' && str_starts_with($r->url(), 'https://llm.example.com/v1/models')
                && ($id !== 'openai' || $r->hasHeader('Authorization', 'Bearer KEY-openai-1234'))
                && ($id !== 'anthropic' || ($r->hasHeader('x-api-key', 'KEY-anthropic-1234') && $r->hasHeader('anthropic-version'))));
        }
    }

    public function test_models_fall_back_to_the_catalog_with_an_error_code(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai');
        $catalog = array_column(config('ai_models.providers.openai.models'), 'id');

        $status = 401;
        $timeout = false;
        Http::fake(['*' => function () use (&$status, &$timeout) {
            return $timeout ? throw new ConnectionException('timed out') : Http::response(['error' => 'KEY-openai-1234'], $status);
        }]);
        foreach ([[401, 'provider_rejected'], [429, 'provider_rate_limited'], [503, 'provider_unavailable']] as [$status, $code]) {
            $res = $this->models('openai')->assertOk()->assertJsonPath('data.source', 'catalog')->assertJsonPath('data.error_code', $code);
            $this->assertSame($catalog, array_column($res->json('data.models'), 'id'));
            $this->assertStringNotContainsString('KEY-', $res->getContent());
        }
        $timeout = true;
        $this->models('openai')->assertOk()->assertJsonPath('data.source', 'catalog')->assertJsonPath('data.error_code', 'provider_timeout');

        // No key: nothing is sent.
        $this->clearKeys('openai');
        config(['services.openai.key' => '', 'services.openai_compatible.base_url' => '']);
        Http::fake();
        $this->models('openai')->assertOk()->assertJsonPath('data.source', 'catalog')->assertJsonPath('data.error_code', 'provider_not_configured');
        $this->models('openai_compatible')->assertOk()->assertJsonPath('data.models', [])->assertJsonPath('data.error_code', 'provider_not_configured');
        Http::assertNothingSent();
    }

    public function test_models_never_contact_an_unsafe_saved_base_url(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai_compatible');
        DB::table('app_settings')->where('key', 'ai.openai_compatible.base_url')->update(['value' => 'https://127.0.0.1/v1']);
        app(AiSettings::class)->forget();
        Http::fake();
        $this->models('openai_compatible')->assertOk()->assertJsonPath('data.source', 'catalog')->assertJsonPath('data.error_code', 'provider_rejected');
        Http::assertNothingSent();
    }

    /** @return array<string, array{0: string, 1: int, 2: array, 3: string, 4: ?string, 5: string}> */
    public static function vendorFailures(): array
    {
        return [
            'gemini 403 region' => ['gemini', 403, ['error' => ['code' => 403, 'message' => 'User location is not supported for the API use.', 'status' => 'PERMISSION_DENIED']], 'provider_rejected', 'PERMISSION_DENIED', 'User location is not supported for the API use.'],
            'gemini 400 key' => ['gemini', 400, ['error' => ['code' => 400, 'message' => 'API key not valid. Please pass a valid API key.', 'status' => 'INVALID_ARGUMENT']], 'provider_rejected', 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.'],
            'openai 401' => ['openai', 401, ['error' => ['message' => 'Incorrect API key provided.', 'type' => 'invalid_request_error', 'code' => 'invalid_api_key']], 'provider_rejected', 'invalid_api_key', 'Incorrect API key provided.'],
            'openai 404' => ['openai', 404, ['error' => ['message' => 'The model `gpt-9` does not exist.', 'type' => 'invalid_request_error', 'code' => 'model_not_found']], 'provider_model_not_found', 'model_not_found', 'The model `gpt-9` does not exist.'],
            'openai 429 quota' => ['openai', 429, ['error' => ['message' => 'You exceeded your current quota.', 'type' => 'insufficient_quota', 'code' => 'insufficient_quota']], 'provider_rate_limited', 'insufficient_quota', 'You exceeded your current quota.'],
            'anthropic 401' => ['anthropic', 401, ['type' => 'error', 'error' => ['type' => 'authentication_error', 'message' => 'invalid x-api-key']], 'provider_rejected', 'authentication_error', 'invalid x-api-key'],
            'anthropic 404' => ['anthropic', 404, ['type' => 'error', 'error' => ['type' => 'not_found_error', 'message' => 'model: claude-x']], 'provider_model_not_found', 'not_found_error', 'model: claude-x'],
            'compatible plain error' => ['openai_compatible', 401, ['error' => 'bad credentials'], 'provider_rejected', null, 'bad credentials'],
        ];
    }

    #[DataProvider('vendorFailures')]
    public function test_failed_test_and_models_calls_carry_admin_diagnostics(string $id, int $status, array $body, string $code, ?string $vendorCode, string $message): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider($id);
        Http::fake(['*' => Http::response($body, $status)]);
        $expected = ['http_status' => $status, 'vendor_code' => $vendorCode, 'message' => $message, 'keys_tried' => 1];

        $res = $this->runTest($id, 'secret prompt text')->assertOk()->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', $code);
        $this->assertSame($expected, $res->json('data.detail'));
        $this->assertStringNotContainsString('secret prompt text', $res->getContent());
        $this->assertStringNotContainsString('KEY-', $res->getContent());

        $res = $this->models($id)->assertOk()->assertJsonPath('data.error_code', $code);
        $this->assertSame($expected, $res->json('data.detail'));
    }

    public function test_model_not_found_is_not_rotated_but_rejected_is(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai');
        $this->addKey('openai', 'KEY-second-0002')->assertOk();
        $calls = 0;
        $status = 404;
        Http::fake(['*' => function () use (&$calls, &$status) {
            $calls++;

            return Http::response(['error' => ['message' => 'nope', 'code' => 'x']], $status);
        }]);

        $res = $this->runTest('openai', 'hi')->assertJsonPath('data.error_code', 'provider_model_not_found');
        $this->assertSame(1, $calls);
        $this->assertSame(1, $res->json('data.detail.keys_tried'));

        $calls = 0;
        $status = 403;
        $res = $this->runTest('openai', 'hi')->assertJsonPath('data.error_code', 'provider_rejected');
        $this->assertSame(2, $calls);
        $this->assertSame(2, $res->json('data.detail.keys_tried'));
    }

    public function test_diagnostic_message_is_sanitized_and_only_from_the_last_key(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai');
        $this->addKey('openai', 'KEY-second-0002')->assertOk();
        $this->addKey('openai', 'KEY-third-0003')->assertOk();
        $n = 0;
        Http::fake(['*' => function () use (&$n) {
            $n++;
            $text = match ($n) {
                1 => 'first key failure',
                2 => 'second key failure',
                default => "Bad <b>key</b> KEY-third-0003 and KEY-openai-1234, Bearer abc.def-123, sk-proj-ABCDEF123456 AIzaSyABCDEFGHIJKLMNOP\x00\x1b[31m\r\nend ".str_repeat('x', 400),
            };

            return Http::response(['error' => ['message' => $text, 'code' => 'c'.$n]], 401);
        }]);

        $res = $this->runTest('openai', 'hi')->assertJsonPath('data.error_code', 'provider_rejected');
        $detail = $res->json('data.detail');
        $this->assertSame(3, $detail['keys_tried']);
        $this->assertSame('c3', $detail['vendor_code']);
        $this->assertLessThanOrEqual(300, mb_strlen($detail['message']));
        $this->assertStringStartsWith('Bad key [redacted] and [redacted], Bearer [redacted] [redacted] [redacted]', $detail['message']);
        $this->assertDoesNotMatchRegularExpression('/[\x00-\x1f\x7f]/', $detail['message']);
        foreach (['KEY-third', 'KEY-openai', 'KEY-second', 'sk-proj', 'AIza', 'abc.def', 'first key', 'second key', '<b>'] as $secret) {
            $this->assertStringNotContainsString($secret, $res->getContent());
        }
    }

    public function test_detail_is_null_on_success_or_when_nothing_was_sent(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai');
        Http::fake(['*' => Http::response(['choices' => [['message' => ['content' => 'Hello']]], 'data' => [['id' => 'gpt-x']]])]);
        $this->runTest('openai', 'hi')->assertJsonPath('data.ok', true)->assertJsonPath('data.detail', null);
        $this->models('openai')->assertJsonPath('data.source', 'provider')->assertJsonPath('data.detail', null);

        $this->clearKeys('openai');
        config(['services.openai.key' => '']);
        $this->runTest('openai', 'hi')->assertJsonPath('data.error_code', 'provider_not_configured')->assertJsonPath('data.detail', null);
        $this->models('openai')->assertJsonPath('data.error_code', 'provider_not_configured')->assertJsonPath('data.detail', null);
    }

    public function test_timeouts_have_a_detail_without_vendor_text_and_the_evaluation_path_stays_generic(): void
    {
        $this->actingAs($this->admin());
        $this->setUpProvider('openai');
        Http::fake(['*' => Http::response(['error' => ['message' => 'VENDOR-SECRET-TEXT', 'code' => 'c']], 401)]);

        try {
            app(AiSettings::class)->makeProvider('openai')->evaluate(self::INPUT);
            $this->fail('expected failure');
        } catch (AiProviderException $e) {
            // Only the machine code is the message (what logs, jobs and scoring records use).
            $this->assertSame(['provider_rejected', false, 'provider_rejected'], [$e->errorCode, $e->retryable, $e->getMessage()]);
        }

        Http::fake(['*' => fn () => throw new ConnectionException('cURL error 28: Operation timed out')]);
        $res = $this->runTest('openai', 'hi')->assertJsonPath('data.error_code', 'provider_timeout');
        $this->assertSame(['http_status' => null, 'vendor_code' => null, 'message' => null, 'keys_tried' => 1], $res->json('data.detail'));
    }

    public function test_consent_disclosure_names_the_active_provider(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/api/v1/ai-consent')->assertOk()
            ->assertJsonPath('data.providers', [['id' => 'gemini', 'label' => 'Google Gemini']])
            ->assertJsonPath('data.disclosure.en', fn ($t) => str_contains($t, 'Google Gemini') && ! str_contains($t, ':provider'));

        $this->actingAs($this->admin());
        $this->save(['active_provider' => 'anthropic'])->assertOk();
        $this->actingAs($user)->getJson('/api/v1/ai-consent')->assertOk()
            ->assertJsonPath('data.disclosure.vi', fn ($t) => str_contains($t, 'Anthropic Claude') && ! str_contains($t, 'Gemini'))
            ->assertJsonCount(1, 'data.providers');
    }
}
