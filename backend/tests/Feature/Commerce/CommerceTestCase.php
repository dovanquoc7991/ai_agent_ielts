<?php

namespace Tests\Feature\Commerce;

use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\Package;
use App\Models\Payment;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Models\WebsiteSetting;
use App\Services\Cart\CartService;
use App\Services\Orders\CheckoutService;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use App\Services\Payments\WebhookSignature;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Auth\AuthTestCase;

abstract class CommerceTestCase extends AuthTestCase
{
    public const WEBHOOK_SECRET = 'whsec_unit_test_secret';

    protected function pkg(array $attrs = [], ?string $state = null): Package
    {
        $f = Package::factory();
        if ($state) {
            $f = $f->{$state}();
        }

        return $f->create($attrs);
    }

    protected function admin(): User
    {
        return User::factory()->admin()->create();
    }

    /** Add via the real API as $user. */
    protected function addToCart(User $user, Package $p, int $qty = 1): TestResponse
    {
        return $this->actingAs($user)->postJson('/api/v1/cart/items', ['package_id' => $p->id, 'quantity' => $qty]);
    }

    protected function checkoutApi(User $user, array $body = [], ?string $key = null): TestResponse
    {
        $body += ['payment_method' => 'manual', 'accept_terms' => true];
        $this->actingAs($user);
        if ($key) {
            $this->withHeader('Idempotency-Key', $key);
        }

        return $this->postJson('/api/v1/checkout', $body);
    }

    /** Service-level order creation (manual provider, PENDING). */
    protected function placeOrder(User $user, array $packages, ?string $method = 'manual'): Order
    {
        $carts = app(CartService::class);
        foreach ($packages as $entry) {
            [$p, $qty] = is_array($entry) ? $entry : [$entry, 1];
            $carts->add($user, $p, $qty);
        }

        return app(CheckoutService::class)->checkout($user, $method, null, null, null)->order;
    }

    protected function adminCtx(?User $admin = null, ?string $eventId = null): PaymentConfirmationContext
    {
        return new PaymentConfirmationContext(PaymentConfirmationContext::SOURCE_ADMIN, eventId: $eventId, actor: $admin ?? $this->admin());
    }

    /** Pay an order through the confirmation service. */
    protected function pay(Order $order, ?User $admin = null): void
    {
        app(PaymentConfirmationService::class)->confirmPaid($order->payments()->firstOrFail(), $this->adminCtx($admin));
    }

    protected function enableTestProvider(bool $withSecret = true): void
    {
        config(['payments.providers.test.enabled' => true]);
        config(['payments.providers.test.webhook_secret' => $withSecret ? self::WEBHOOK_SECRET : null]);
    }

    protected function setSetting(string $key, mixed $value, bool $public = true): void
    {
        WebsiteSetting::query()->updateOrCreate(['key' => $key], ['group' => 'commerce', 'value' => $value, 'is_public' => $public]);
    }

    /** Signed server-to-server webhook call. */
    protected function webhook(string $provider, array $body, ?string $secret = self::WEBHOOK_SECRET, ?int $ts = null, ?string $signature = null): TestResponse
    {
        $raw = json_encode($body);
        $ts ??= time();
        $signature ??= $secret ? WebhookSignature::sign($secret, (string) $ts, $raw) : 'none';

        return $this->call('POST', "/api/v1/webhooks/payments/{$provider}", [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_WEBHOOK_TIMESTAMP' => (string) $ts,
            'HTTP_X_WEBHOOK_SIGNATURE' => $signature,
        ], $raw);
    }

    protected function providerEvent(Payment $payment, string $type = 'payment.succeeded', ?string $eventId = null, array $extra = []): array
    {
        return $extra + [
            'event_id' => $eventId ?? 'evt_'.bin2hex(random_bytes(6)),
            'type' => $type,
            'payment_id' => $payment->public_id,
            'amount' => $payment->amount,
            'currency' => $payment->currency,
        ];
    }

    /** A pending order paid with the TEST provider (enabled for the test). */
    protected function providerOrder(User $user, ?Package $package = null): Order
    {
        $this->enableTestProvider();

        return $this->placeOrder($user, [$package ?? $this->pkg()], 'test');
    }

    protected function entitlementCount(): int
    {
        return UserEntitlement::query()->count();
    }

    protected function paymentStatus(Order $order): PaymentStatus
    {
        return $order->payments()->firstOrFail()->status;
    }
}
