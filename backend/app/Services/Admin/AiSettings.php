<?php

namespace App\Services\Admin;

use App\Models\AppSetting;
use App\Models\User;
use App\Services\Writing\AiEvaluationProvider;
use App\Services\Writing\AiProviderException;
use App\Services\Writing\AnthropicProvider;
use App\Services\Writing\FakeAiProvider;
use App\Services\Writing\GeminiProvider;
use App\Services\Writing\HttpAiProvider;
use App\Services\Writing\OpenAiCompatibleProvider;
use App\Services\Writing\OpenAiProvider;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Effective AI settings: an `app_settings` row (set by an admin) overrides the config/.env default. API keys are stored
 * encrypted and are never returned (only masked), logged or audited. Registered as a scoped binding (one read per
 * request/job). The providers and their selectable models are the catalog in `config/ai_models.php`.
 *
 * Storage keys: global `ai.<name>`; per provider `ai.<provider>.api_keys` (encrypted JSON list of {id, value}),
 * `ai.<provider>.model|base_url`. The earlier rows (`ai.<provider>.api_key`, `ai.provider`, `ai.gemini_api_key`,
 * `ai.gemini_model`) are still read as a fallback and migrated lazily, so nothing has to be migrated up front.
 * Timeouts are config only (`exam.writing.ai.timeout|connect_timeout`).
 */
class AiSettings
{
    private const FIELDS = ['model' => 'model', 'base_url' => 'base_url'];

    public const MAX_KEYS = 10;

    /** name => [config path, type, legacy storage name] */
    private const GLOBALS = [
        'enabled' => ['exam.writing.ai.enabled', 'bool', null],
        'active_provider' => ['exam.writing.ai.provider', 'string', 'provider'],
        'monthly_user_limit' => ['exam.writing.ai.monthly_user_limit', 'int', null],
        'monthly_global_cap' => ['exam.writing.ai.monthly_global_cap', 'int', null],
        'rate_per_minute' => ['exam.writing.ai.rate_per_minute', 'int', null],
    ];

    private const LEGACY_PROVIDER_FIELDS = ['gemini' => ['model' => 'gemini_model']];

    /** Pre-list single-key rows of a provider (the first is the current single-key row, the second the older gemini one). */
    private function legacyKeyRows(string $provider): array
    {
        return array_values(array_filter(["{$provider}.api_key", $provider === 'gemini' ? 'gemini_api_key' : null]));
    }

    private const TEST_TEXT_LIMIT = 4000;

    private const MODEL_LIST_CAP = 200;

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

    /** @param  'model'|'base_url'  $field */
    public function provider(string $provider, string $field): string
    {
        $legacy = self::LEGACY_PROVIDER_FIELDS[$provider][$field] ?? null;
        $raw = $this->stored(...array_filter(["{$provider}.{$field}", $legacy]));

        return (string) ($raw ?? config('services.'.$provider.'.'.self::FIELDS[$field]) ?? '');
    }

    /**
     * Keys added by an admin: one encrypted JSON row `ai.<provider>.api_keys` holding `[{id, value}]`. Without that row a
     * pre-list single-key row counts as the first key (its id is derived from the key, so it is stable until it is migrated
     * into the list by the first add/remove).
     *
     * @return list<array{id: string, value: string}>
     */
    private function managedKeys(string $provider): array
    {
        $stored = $this->stored("{$provider}.api_keys");
        $list = $stored === null ? null : json_decode($stored, true);
        if (is_array($list)) {
            return array_values(array_filter($list, fn ($k) => is_array($k) && is_string($k['id'] ?? null) && is_string($k['value'] ?? null) && $k['value'] !== ''));
        }
        $legacy = $this->stored(...$this->legacyKeyRows($provider));

        return $legacy === null ? [] : [['id' => $this->legacyKeyId($provider, $legacy), 'value' => $legacy]];
    }

    private function legacyKeyId(string $provider, string $value): string
    {
        $h = hash_hmac('sha256', $provider.'|'.$value, (string) config('app.key'));

        return substr($h, 0, 8).'-'.substr($h, 8, 4).'-4'.substr($h, 12, 3).'-a'.substr($h, 15, 3).'-'.substr($h, 18, 12);
    }

    /** @return list<string> the environment/config key of a provider (empty when unset) */
    private function environmentKeys(string $provider): array
    {
        $key = trim((string) config("services.{$provider}.key"));

        return $key === '' ? [] : [$key];
    }

    /**
     * The keys a provider call uses, in order: the managed keys, else the config/.env key. This is the single entry
     * point for any feature that talks to the AI vendors (Writing evaluation, playground, model list).
     *
     * @return list<string>
     */
    public function apiKeys(string $provider): array
    {
        $managed = array_column($this->managedKeys($provider), 'value');

        return $managed !== [] ? $managed : $this->environmentKeys($provider);
    }

    /** Adds a key (a duplicate is ignored). Audited without the value. */
    public function addKey(string $provider, string $value, User $actor, Request $request): void
    {
        $added = false;
        DB::transaction(function () use ($provider, $value, $actor, &$added) {
            $this->forget();
            $keys = $this->managedKeys($provider);
            foreach ($keys as $key) {
                if (hash_equals($key['value'], $value)) {
                    return;
                }
            }
            if (count($keys) >= self::MAX_KEYS) {
                throw ValidationException::withMessages(['key' => 'A provider can have at most '.self::MAX_KEYS.' API keys.']);
            }
            $keys[] = ['id' => (string) Str::uuid(), 'value' => $value];
            $this->saveKeys($provider, $keys, $actor);
            $added = true;
        });
        $this->forget();
        if ($added) {
            AuditLogger::recordFor('ai_settings.key_added', AppSetting::query()->firstOrNew(['key' => 'ai']), $actor, ['provider' => $provider, 'keys_total' => count($this->managedKeys($provider))], request: $request);
        }
    }

    /** @return bool false when the provider has no managed key with that id */
    public function removeKey(string $provider, string $id, User $actor, Request $request): bool
    {
        $removed = false;
        DB::transaction(function () use ($provider, $id, $actor, &$removed) {
            $this->forget();
            $keys = $this->managedKeys($provider);
            $rest = array_values(array_filter($keys, fn ($k) => $k['id'] !== $id));
            if (count($rest) === count($keys)) {
                return;
            }
            $this->saveKeys($provider, $rest, $actor);
            $removed = true;
        });
        $this->forget();
        if ($removed) {
            AuditLogger::recordFor('ai_settings.key_removed', AppSetting::query()->firstOrNew(['key' => 'ai']), $actor, ['provider' => $provider, 'keys_total' => count($this->managedKeys($provider))], request: $request);
        }

        return $removed;
    }

    /** Writes the list and drops the pre-list rows (lazy migration); an empty list deletes everything so the .env key applies. */
    private function saveKeys(string $provider, array $keys, User $actor): void
    {
        if ($keys !== []) {
            $this->put("{$provider}.api_keys", json_encode($keys, JSON_THROW_ON_ERROR), true, $actor);
        }
        $this->remove([...$this->legacyKeyRows($provider), ...($keys === [] ? ["{$provider}.api_keys"] : [])]);
    }

    /** @return array<string, array{label: string, custom: bool, models: list<array{id: string, label: string, note: string}>}> */
    public function catalog(): array
    {
        return (array) config('ai_models.providers');
    }

    /** @return list<string> */
    public function modelIds(string $provider): array
    {
        return array_column($this->catalog()[$provider]['models'] ?? [], 'id');
    }

    public function isCustom(string $provider): bool
    {
        return (bool) ($this->catalog()[$provider]['custom'] ?? false);
    }

    public function label(string $provider): string
    {
        return $this->catalog()[$provider]['label'] ?? 'Fake (demo)';
    }

    /** @return list<string> ids that may be the active provider (`fake` only outside production) */
    public function selectableProviderIds(): array
    {
        $ids = array_keys($this->catalog());
        if (! app()->environment('production')) {
            $ids[] = 'fake';
        }

        return $ids;
    }

    /** @return list<array{id: string, label: string}> vendors that may receive an essay (shown in the student disclosure) */
    public function disclosureProviders(): array
    {
        $id = $this->get('active_provider');

        return [['id' => $id, 'label' => $this->label($id)]];
    }

    /** Stars plus the last 4 characters; a key shorter than 8 characters is all stars. */
    private static function mask(string $value): string
    {
        $length = strlen($value);

        return $length < 8 ? str_repeat('*', max(4, $length)) : str_repeat('*', max(4, $length - 4)).substr($value, -4);
    }

    /** Admin view of the settings. Keys are only reported masked (stars + last 4 characters). */
    public function present(): array
    {
        $providers = [];
        foreach ($this->catalog() as $id => $meta) {
            $managed = $this->managedKeys($id);
            $environment = $managed === [] ? $this->environmentKeys($id) : [];
            $baseUrl = $this->provider($id, 'base_url');
            $custom = (bool) $meta['custom'];
            $providers[] = [
                'id' => $id,
                'label' => $meta['label'],
                'keys' => array_map(fn (array $k) => ['id' => $k['id'], 'masked' => self::mask($k['value'])], $managed),
                'key_count' => count($managed) + count($environment),
                'source' => $managed !== [] ? 'website' : ($environment !== [] ? 'environment' : 'none'),
                'model' => $this->provider($id, 'model'),
                'models' => array_map(fn (array $m) => ['id' => $m['id'], 'label' => $m['label'], 'note' => $m['note'] ?? ''], $meta['models']),
                'base_url' => $custom && $baseUrl !== '' ? $baseUrl : null,
                'custom_model' => $custom,
            ];
        }

        return [
            'enabled' => $this->get('enabled'),
            'active_provider' => $this->get('active_provider'),
            'providers' => $providers,
            'monthly_user_limit' => $this->get('monthly_user_limit'),
            'monthly_global_cap' => $this->get('monthly_global_cap'),
            'rate_per_minute' => $this->get('rate_per_minute'),
        ];
    }

    /**
     * Save validated input. A null value deletes the override (back to the .env default); an absent field is untouched.
     * API keys are not part of this: see addKey()/removeKey().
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
            foreach (array_keys($this->catalog()) as $id) {
                $in = $input['providers'][$id] ?? [];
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

    /** The provider the Writing evaluation uses: the active one. */
    public function resolveProvider(): AiEvaluationProvider
    {
        return $this->makeProvider($this->get('active_provider'));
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
     * Admin playground: one plain generation with the admin's prompt, using the SAVED key (and the saved model unless
     * `$model` is given). Never returns or logs the key; the prompt and the reply are not logged either.
     *
     * @return array{ok: bool, provider: string, model: string, response_text: ?string, error_code: ?string, detail: ?array, latency_ms: int}
     */
    public function runTest(string $prompt, ?string $provider, ?string $model, User $actor, Request $request): array
    {
        $provider ??= $this->get('active_provider');
        $impl = $this->makeProvider($provider);
        $model = ($model === null || $model === '') ? $impl->model() : $model;
        $text = null;
        $error = null;
        $detail = null;
        $started = hrtime(true);
        try {
            $text = $impl instanceof HttpAiProvider || $impl instanceof FakeAiProvider ? $impl->generate($prompt, $model) : null;
        } catch (AiProviderException $e) {
            $error = $e->errorCode;
            $detail = $e->detail;
        }
        $latency = (int) round((hrtime(true) - $started) / 1_000_000);

        AuditLogger::recordFor('ai_settings.tested', AppSetting::query()->firstOrNew(['key' => 'ai']), $actor, ['provider' => $provider, 'model' => $model, 'ok' => $error === null], request: $request);

        return [
            'ok' => $error === null,
            'provider' => $provider,
            'model' => $model,
            'response_text' => $text === null ? null : mb_substr($text, 0, self::TEST_TEXT_LIMIT),
            'error_code' => $error,
            'detail' => $detail,
            'latency_ms' => $latency,
        ];
    }

    /**
     * Live model list of a provider (saved key/base URL). Any failure or a missing key falls back to the configured
     * catalog with the error code, so the UI always has something to offer. The key is never returned or logged.
     *
     * @return array{provider: string, source: string, models: list<array{id: string, label: string}>, error_code: ?string, detail: ?array}
     */
    public function liveModels(?string $provider): array
    {
        $provider ??= $this->get('active_provider');
        $impl = $this->makeProvider($provider);
        $error = 'provider_not_configured';
        $detail = null;
        if ($impl instanceof HttpAiProvider) {
            try {
                $ids = array_filter($impl->listModels(), fn ($id) => preg_match('/^[A-Za-z0-9._\-:\/]{1,100}$/', $id) === 1);
                $ids = array_values(array_unique($ids));
                sort($ids);

                return [
                    'provider' => $provider,
                    'source' => 'provider',
                    'models' => array_map(fn ($id) => ['id' => $id, 'label' => $id], array_slice($ids, 0, self::MODEL_LIST_CAP)),
                    'error_code' => null,
                    'detail' => null,
                ];
            } catch (AiProviderException $e) {
                $error = $e->errorCode;
                $detail = $e->detail;
            }
        }

        return [
            'provider' => $provider,
            'source' => 'catalog',
            'models' => array_map(fn (array $m) => ['id' => $m['id'], 'label' => $m['label']], $this->catalog()[$provider]['models'] ?? []),
            'error_code' => $error,
            'detail' => $detail,
        ];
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
