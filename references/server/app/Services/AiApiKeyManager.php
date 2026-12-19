<?php

namespace App\Services;

use App\Models\AppSetting;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use RuntimeException;

class AiApiKeyManager
{
    private const SETTING_KEYS = [
        'gemini' => 'ai_api_keys_gemini',
        'openai' => 'ai_api_keys_openai',
    ];

    private const MODEL_SETTING_KEYS = [
        'gemini' => 'ai_model_gemini',
        'openai' => 'ai_model_openai',
    ];

    private const DEFAULT_MODELS = [
        'gemini' => 'gemini-2.5-flash',
        'openai' => 'gpt-4o-mini',
    ];

    public function providers(): array
    {
        return [
            $this->providerStatus('gemini', 'Google Gemini'),
            $this->providerStatus('openai', 'OpenAI'),
        ];
    }

    public function getKeys(string $provider): array
    {
        $managedKeys = $this->getManagedKeys($provider);

        return $managedKeys
            ? array_column($managedKeys, 'value')
            : $this->getEnvironmentKeys($provider);
    }

    public function addKey(string $provider, string $value): void
    {
        $keys = $this->getManagedKeys($provider);

        foreach ($keys as $key) {
            if (hash_equals($key['value'], $value)) {
                return;
            }
        }

        $keys[] = [
            'id' => (string) Str::uuid(),
            'value' => $value,
        ];

        $this->saveManagedKeys($provider, $keys);
    }

    public function removeKey(string $provider, string $id): bool
    {
        $keys = $this->getManagedKeys($provider);
        $remainingKeys = array_values(array_filter(
            $keys,
            static fn (array $key) => $key['id'] !== $id
        ));

        if (count($remainingKeys) === count($keys)) {
            return false;
        }

        if ($remainingKeys) {
            $this->saveManagedKeys($provider, $remainingKeys);
        } else {
            AppSetting::query()->where('key', self::SETTING_KEYS[$provider])->delete();
        }

        return true;
    }

    private function providerStatus(string $provider, string $label): array
    {
        $managedKeys = $this->getManagedKeys($provider);
        $environmentKeys = $managedKeys ? [] : $this->getEnvironmentKeys($provider);

        return [
            'provider' => $provider,
            'label' => $label,
            'source' => $managedKeys ? 'website' : ($environmentKeys ? 'environment' : 'none'),
            'keyCount' => count($managedKeys ?: $environmentKeys),
            'model' => $this->getModel($provider),
            'keys' => array_map(
                static fn (array $key) => [
                    'id' => $key['id'],
                    'masked' => str_repeat('*', max(4, strlen($key['value']) - 4))
                        . substr($key['value'], -4),
                ],
                $managedKeys
            ),
        ];
    }

    public function getModel(string $provider, ?string $defaultModel = null): string
    {
        $model = AppSetting::getValue(self::MODEL_SETTING_KEYS[$provider]);

        return is_string($model) && trim($model) !== ''
            ? trim($model)
            : ($defaultModel ?: self::DEFAULT_MODELS[$provider]);
    }

    public function saveModel(string $provider, string $model): void
    {
        AppSetting::setValue(self::MODEL_SETTING_KEYS[$provider], $model);
    }

    private function getManagedKeys(string $provider): array
    {
        $encrypted = AppSetting::getValue(self::SETTING_KEYS[$provider]);
        if (!is_string($encrypted) || $encrypted === '') {
            return [];
        }

        $keys = json_decode(Crypt::decryptString($encrypted), true);
        if (!is_array($keys)) {
            throw new RuntimeException("Stored {$provider} API keys have an invalid format.");
        }

        foreach ($keys as $key) {
            if (
                !is_array($key)
                || !isset($key['id'], $key['value'])
                || !is_string($key['id'])
                || !is_string($key['value'])
            ) {
                throw new RuntimeException("Stored {$provider} API keys have an invalid format.");
            }
        }

        return array_values($keys);
    }

    private function saveManagedKeys(string $provider, array $keys): void
    {
        AppSetting::setValue(
            self::SETTING_KEYS[$provider],
            Crypt::encryptString(json_encode($keys, JSON_THROW_ON_ERROR))
        );
    }

    private function getEnvironmentKeys(string $provider): array
    {
        if ($provider === 'openai') {
            $keys = [config('services.openai.key')];
        } else {
            $keys = [
                config('services.gemini.key'),
                config('services.gemini.key_2'),
                config('services.gemini.key_3'),
            ];

            $additionalKeys = config('services.gemini.keys');
            if (is_string($additionalKeys)) {
                $additionalKeys = explode(',', $additionalKeys);
            }
            if (is_array($additionalKeys)) {
                $keys = array_merge($keys, $additionalKeys);
            }
        }

        return array_values(array_unique(array_filter(
            array_map(static fn ($key) => is_string($key) ? trim($key) : '', $keys)
        )));
    }
}
