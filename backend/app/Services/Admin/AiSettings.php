<?php

namespace App\Services\Admin;

use App\Models\AppSetting;
use App\Models\User;
use App\Services\Writing\AiEvaluationProvider;
use App\Services\Writing\AnthropicProvider;
use App\Services\Writing\FakeAiProvider;
use App\Services\Writing\FallbackAiProvider;
use App\Services\Writing\GeminiProvider;
use App\Services\Writing\HttpAiProvider;
use App\Services\Writing\OpenAiCompatibleProvider;
use App\Services\Writing\OpenAiProvider;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Effective AI settings: an `app_settings` row (set by an admin) overrides the config/.env default. API keys are stored
 * encrypted and are never returned, logged or audited. Registered as a scoped binding (one read per request/job).
 *
 * Storage keys: global `ai.<name>`; per provider `ai.<provider>.api_key|model|base_url`. The pre-multi-provider rows
 * (`ai.provider`, `ai.gemini_api_key`, `ai.gemini_model`, `ai.gemini_timeout`, `ai.gemini_connect_timeout`) are still
 * read as a fallback, so nothing has to be migrated.
 */
class AiSettings
{
    /** Real providers; `fake` is added outside production. `models` are only suggestions for the UI. */
    public const PROVIDERS = [
        'gemini' => ['label' => 'Google Gemini', 'models' => ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash']],
        'openai' => ['label' => 'OpenAI', 'models' => ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1']],
        'anthropic' => ['label' => 'Anthropic Claude', 'models' => ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-5']],
        'openai_compatible' => ['label' => 'OpenAI-compatible service', 'models' => []],
    ];

    private const FIELDS = ['api_key' => 'key', 'model' => 'model', 'base_url' => 'base_url'];

    /** name => [config path, type, legacy storage name] */
    private const GLOBALS = [
        'enabled' => ['exam.writing.ai.enabled', 'bool', null],
        'active_provider' => ['exam.writing.ai.provider', 'string', 'provider'],
        'fallback_provider' => ['exam.writing.ai.fallback_provider', 'string', null],
        'monthly_user_limit' => ['exam.writing.ai.monthly_user_limit', 'int', null],
        'monthly_global_cap' => ['exam.writing.ai.monthly_global_cap', 'int', null],
        'rate_per_minute' => ['exam.writing.ai.rate_per_minute', 'int', null],
        'timeout' => ['exam.writing.ai.timeout', 'int', 'gemini_timeout'],
        'connect_timeout' => ['exam.writing.ai.connect_timeout', 'int', 'gemini_connect_timeout'],
    ];

    private const LEGACY_PROVIDER_FIELDS = ['gemini' => ['api_key' => 'gemini_api_key', 'model' => 'gemini_model']];

    /** @var array<string, AppSetting>|null */
    private ?array $rows = null;

    /** Stored plain value of the first non-empty key, or null. */
    private function stored(string ...$names): ?string
    {
        $this->rows ??= AppSetting::query()->where('key', 'like', 'ai.%')->get()->keyBy('key')->all();
        foreach ($names as $name) {
            $plain = ($this->rows['ai.'.$name] ?? null)?->plain();
            if ($plain !== null && $plain !== '') {
                return $plain;
            }
        }

        return null;
    }

    public function forget(): void
    {
        $this->rows = null;
    }

    private function cast(mixed $value, string $type): mixed
    {
        return match ($type) {
            'bool' => is_string($value) ? $value === '1' : (bool) $value,
            'int' => (int) $value,
            default => (string) ($value ?? ''),
        };
    }

    public function get(string $name): mixed
    {
        [$path, $type, $legacy] = self::GLOBALS[$name];
        $raw = $this->stored(...array_filter([$name, $legacy]));

        return $this->cast($raw ?? config($path), $type);
    }

    /** The config/.env default of a global setting (what a reset returns to). */
    public function defaultFor(string $name): mixed
    {
        [$path, $type] = self::GLOBALS[$name];

        return $this->cast(config($path), $type);
    }

    /** @param  'api_key'|'model'|'base_url'  $field */
    public function provider(string $provider, string $field): string
    {
        $legacy = self::LEGACY_PROVIDER_FIELDS[$provider][$field] ?? null;
        $raw = $this->stored(...array_filter(["{$provider}.{$field}", $legacy]));

        return (string) ($raw ?? config('services.'.$provider.'.'.self::FIELDS[$field]) ?? '');
    }

    public function label(string $provider): string
    {
        return self::PROVIDERS[$provider]['label'] ?? 'Fake (demo)';
    }

    /** @return list<array{id: string, label: string}> selectable for the active provider */
    public function providerOptions(): array
    {
        $ids = array_keys(self::PROVIDERS);
        if (! app()->environment('production')) {
            $ids[] = 'fake';
        }

        return array_map(fn (string $id) => ['id' => $id, 'label' => $this->label($id)], $ids);
    }

    /** @return list<array{id: string, label: string}> vendors that may receive an essay (shown in the student disclosure) */
    public function disclosureProviders(): array
    {
        $ids = [$this->get('active_provider')];
        $fallback = $this->fallbackName();
        if ($fallback !== null) {
            $ids[] = $fallback;
        }

        return array_map(fn (string $id) => ['id' => $id, 'label' => $this->label($id)], $ids);
    }

    /** The fallback provider id when it is a real provider different from the active one. */
    private function fallbackName(): ?string
    {
        $fallback = $this->get('fallback_provider');

        return isset(self::PROVIDERS[$fallback]) && $fallback !== $this->get('active_provider') ? $fallback : null;
    }

    /** Admin view of the settings. Keys are only reported as set or not, with their last 4 characters. */
    public function present(): array
    {
        $providers = [];
        $overriddenProviders = [];
        foreach (self::PROVIDERS as $id => $meta) {
            $key = $this->provider($id, 'api_key');
            $baseUrl = $this->provider($id, 'base_url');
            $providers[$id] = [
                'label' => $meta['label'],
                'key_set' => $key !== '',
                'key_hint' => strlen($key) >= 8 ? '****'.substr($key, -4) : null,
                'model' => $this->provider($id, 'model'),
                'base_url' => $baseUrl !== '' ? $baseUrl : null,
                'base_url_required' => $id === 'openai_compatible',
                'suggested_models' => $meta['models'],
            ];
            foreach (array_keys(self::FIELDS) as $field) {
                $legacy = self::LEGACY_PROVIDER_FIELDS[$id][$field] ?? null;
                $overriddenProviders[$id][$field] = $this->stored(...array_filter(["{$id}.{$field}", $legacy])) !== null;
            }
        }
        $overridden = [];
        foreach (self::GLOBALS as $name => [, , $legacy]) {
            $overridden[$name] = $this->stored(...array_filter([$name, $legacy])) !== null;
        }
        $overridden['providers'] = $overriddenProviders;

        return [
            'enabled' => $this->get('enabled'),
            'active_provider' => $this->get('active_provider'),
            'fallback_provider' => $this->fallbackName(),
            'provider_options' => $this->providerOptions(),
            'providers' => $providers,
            'monthly_user_limit' => $this->get('monthly_user_limit'),
            'monthly_global_cap' => $this->get('monthly_global_cap'),
            'rate_per_minute' => $this->get('rate_per_minute'),
            'timeout' => $this->get('timeout'),
            'connect_timeout' => $this->get('connect_timeout'),
            'overridden' => $overridden,
        ];
    }

    /**
     * Save validated input. A null value deletes the override (back to the .env default); an absent field is untouched.
     * `providers.<id>.api_key`: absent or "" keeps the stored key; `clear_api_key` => true removes it.
     *
     * @param  array<string, mixed>  $input
     */
    public function update(array $input, User $actor, Request $request): void
    {
        $changed = [];
        DB::transaction(function () use ($input, $actor, &$changed) {
            foreach (self::GLOBALS as $name => [, $type, $legacy]) {
                if (! array_key_exists($name, $input)) {
                    continue;
                }
                $value = $input[$name];
                if ($value === null) {
                    $this->remove(array_filter([$name, $legacy]));
                    $changed[$name] = 'reset';
                } else {
                    $this->put($name, $type === 'bool' ? ($value ? '1' : '0') : (string) $value, false, $actor);
                    $changed[$name] = $value;
                }
            }
            foreach (array_keys(self::PROVIDERS) as $id) {
                $in = $input['providers'][$id] ?? [];
                $legacyKey = self::LEGACY_PROVIDER_FIELDS[$id]['api_key'] ?? null;
                if ($in['clear_api_key'] ?? false) {
                    $this->remove(array_filter(["{$id}.api_key", $legacyKey]));
                    $changed["{$id}.key"] = 'cleared';
                } elseif (($in['api_key'] ?? '') !== '') {
                    $this->put("{$id}.api_key", $in['api_key'], true, $actor);
                    $changed["{$id}.key"] = 'changed'; // the value itself never reaches the audit trail
                }
                foreach (['model', 'base_url'] as $field) {
                    if (! array_key_exists($field, $in)) {
                        continue;
                    }
                    if ($in[$field] === null || $in[$field] === '') {
                        $this->remove(array_filter(["{$id}.{$field}", self::LEGACY_PROVIDER_FIELDS[$id][$field] ?? null]));
                        $changed["{$id}.{$field}"] = 'reset';
                    } else {
                        $this->put("{$id}.{$field}", $in[$field], false, $actor);
                        $changed["{$id}.{$field}"] = $in[$field];
                    }
                }
            }
        });
        $this->forget();

        if ($changed !== []) {
            AuditLogger::recordFor('ai_settings.updated', AppSetting::query()->firstOrNew(['key' => 'ai']), $actor, ['changes' => $changed], request: $request);
        }
    }

    private function put(string $name, string $value, bool $secret, User $actor): void
    {
        $row = AppSetting::query()->where('key', 'ai.'.$name)->first() ?? new AppSetting(['key' => 'ai.'.$name, 'is_secret' => $secret]);
        $row->updated_by = $actor->id;
        $row->setPlain($value);
        $row->save();
    }

    /** @param  array<int, string>  $names */
    private function remove(array $names): void
    {
        AppSetting::query()->whereIn('key', array_map(fn ($n) => 'ai.'.$n, $names))->delete();
    }

    /** The provider the Writing evaluation uses: the active one, wrapped with the fallback when one is set. */
    public function resolveProvider(): AiEvaluationProvider
    {
        $primary = $this->makeProvider($this->get('active_provider'));
        $fallback = $this->fallbackName();

        return $fallback === null ? $primary : new FallbackAiProvider($primary, $this->makeProvider($fallback));
    }

    public function makeProvider(string $name): AiEvaluationProvider
    {
        return match ($name) {
            'openai' => new OpenAiProvider,
            'anthropic' => new AnthropicProvider,
            'openai_compatible' => new OpenAiCompatibleProvider,
            'fake' => app()->environment('production') ? new GeminiProvider : new FakeAiProvider,
            default => new GeminiProvider,
        };
    }

    /**
     * Minimal connectivity check with a fixed harmless prompt (no user data). Returns an error code or null when OK.
     * Uses the saved settings (not the form). Never includes the key or the provider response in the result.
     */
    public function testConnection(?string $provider = null): ?string
    {
        $impl = $this->makeProvider($provider ?? $this->get('active_provider'));

        return $impl instanceof HttpAiProvider ? $impl->test() : null;
    }

    /**
     * SSRF guard for a provider base URL: https only, no credentials in the URL, no loopback/private/reserved target.
     * Hostnames are resolved (IPv4) and every address is checked; an unresolvable host passes here (nothing can connect
     * to it). Everything is allowed when the app environment is `local`. Returns an error message or null.
     */
    public function checkBaseUrl(string $url): ?string
    {
        $parts = parse_url($url);
        if ($parts === false || empty($parts['scheme']) || empty($parts['host'])) {
            return 'must be a valid URL';
        }
        if (isset($parts['user']) || isset($parts['pass'])) {
            return 'must not contain credentials';
        }
        $local = app()->environment('local');
        $scheme = strtolower($parts['scheme']);
        if ($scheme !== 'https' && ! ($local && $scheme === 'http')) {
            return 'must use https';
        }
        if ($local) {
            return null;
        }
        $host = strtolower(trim($parts['host'], '[]'));
        $isIp = filter_var($host, FILTER_VALIDATE_IP) !== false;
        if (! $isIp && (preg_match('/^[0-9a-fx.]+$/', $host) === 1 // numeric tricks such as 2130706433 or 0x7f.1
            || $host === 'localhost' || preg_match('/\.(localhost|local|internal|lan|home|corp)$/', $host) === 1)) {
            return 'must not point to a private or local address';
        }
        $ips = $isIp ? [$host] : (gethostbynamel($host) ?: []);
        foreach ($ips as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                return 'must not point to a private or local address';
            }
        }

        return null;
    }
}
