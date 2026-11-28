<?php

namespace App\Services\Payments;

use App\Services\Payments\Providers\ManualProvider;
use App\Services\Payments\Providers\TestProvider;

/**
 * Registry of known providers. Which ones are usable is decided by config at call time (never cached), and test
 * providers are removed whenever the app runs in production.
 */
class PaymentProviderRegistry
{
    /** @var array<string, PaymentProvider> */
    private array $providers = [];

    /** @param iterable<PaymentProvider> $providers */
    public function __construct(?iterable $providers = null)
    {
        foreach ($providers ?? [new ManualProvider, new TestProvider] as $p) {
            $this->providers[$p->key()] = $p;
        }
    }

    /** Known provider regardless of enabled state (used to render history of old payments). */
    public function find(string $key): ?PaymentProvider
    {
        return $this->providers[$key] ?? null;
    }

    /** @return array<string, PaymentProvider> enabled providers in preference order (default first). */
    public function enabled(): array
    {
        $enabled = array_filter($this->providers, fn (PaymentProvider $p) => $this->usable($p));
        $default = (string) config('payments.default', 'manual');
        uksort($enabled, fn ($a, $b) => [$a !== $default, $a] <=> [$b !== $default, $b]);

        return $enabled;
    }

    public function enabledOrNull(string $key): ?PaymentProvider
    {
        $p = $this->providers[$key] ?? null;

        return $p && $this->usable($p) ? $p : null;
    }

    /** @throws ProviderUnavailableException */
    public function enabledOrFail(string $key): PaymentProvider
    {
        return $this->enabledOrNull($key) ?? throw new ProviderUnavailableException($key);
    }

    private function usable(PaymentProvider $p): bool
    {
        // HARD BLOCK: test/sandbox providers never run in production, whatever the config says.
        if ($p->isTest() && app()->environment('production')) {
            return false;
        }

        return $p->isEnabled();
    }
}
