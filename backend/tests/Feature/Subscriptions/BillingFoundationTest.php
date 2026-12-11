<?php

namespace Tests\Feature\Subscriptions;

use App\Enums\PaymentStatus;
use App\Enums\PlanTier;
use App\Enums\SubscriptionStatus;
use App\Models\PaymentTransaction;
use App\Models\Subscription;
use App\Models\SubscriptionPlan;
use App\Models\User;
use App\Services\Entitlements\PlanService;
use Illuminate\Support\Str;
use Tests\Feature\Auth\AuthTestCase;

class BillingFoundationTest extends AuthTestCase
{
    private function paidPlan(string $currency = 'VND'): SubscriptionPlan
    {
        return SubscriptionPlan::factory()->create([
            'code' => 'plus-monthly-'.$currency,
            'tier' => PlanTier::PLUS,
            'billing_interval' => 'MONTHLY',
            'price_amount' => $currency === 'VND' ? 99000 : 499,
            'currency' => $currency,
        ]);
    }

    private function payment(User $user, SubscriptionPlan $plan, ?Subscription $subscription = null): PaymentTransaction
    {
        return PaymentTransaction::query()->create([
            'public_id' => (string) Str::ulid(),
            'user_id' => $user->id,
            'subscription_plan_id' => $plan->id,
            'subscription_id' => $subscription?->id,
            'provider' => 'MANUAL_TEST',
            'provider_method' => 'BANK_CARD',
            'status' => PaymentStatus::SUCCEEDED,
            'amount' => 10000,
            'currency' => 'VND',
            'merchant_order_id' => (string) Str::ulid(),
            'provider_transaction_id' => (string) Str::ulid(),
            'idempotency_key' => (string) Str::ulid(),
            'paid_at' => now(),
        ]);
    }

    public function test_checkout_requires_verified_email_and_stays_unavailable_without_a_gateway(): void
    {
        $plan = $this->paidPlan();
        $unverified = $this->customer(['email_verified_at' => null]);
        $this->actingAs($unverified)->postJson('/api/v1/billing/checkout', [
            'plan_code' => $plan->code,
            'payment_method' => 'MOMO_WALLET',
        ], ['Idempotency-Key' => 'checkout-unverified'])
            ->assertForbidden()->assertJsonPath('reason', 'email_verification_required');

        $verified = $this->customer();
        $this->actingAs($verified)->postJson('/api/v1/billing/checkout', [
            'plan_code' => $plan->code,
            'payment_method' => 'MOMO_WALLET',
        ], ['Idempotency-Key' => 'checkout-no-provider'])
            ->assertStatus(503)->assertJsonPath('reason', 'payment_provider_unavailable');
        $this->assertDatabaseCount('payment_transactions', 0);
    }

    public function test_cancellation_keeps_the_subscription_current_until_period_end(): void
    {
        $user = $this->customer();
        $plan = $this->paidPlan();
        $end = now()->addDays(10);
        $subscription = Subscription::factory()->create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'tier' => PlanTier::PLUS,
            'status' => SubscriptionStatus::ACTIVE,
            'current_period_start' => now()->subDay(),
            'current_period_end' => $end,
            'provider' => null,
        ]);

        $this->actingAs($user)->postJson('/api/v1/me/subscription/cancel')->assertOk()
            ->assertJsonPath('data.status', 'CANCELED')
            ->assertJsonPath('data.cancel_at_period_end', true);
        $this->assertSame(PlanTier::PLUS, app(PlanService::class)->tierFor($user));

        $this->travelTo($end->copy()->addSecond());
        $this->assertSame(PlanTier::FREE, app(PlanService::class)->tierFor($user));
        $this->assertTrue($subscription->fresh()->cancel_at_period_end);
    }

    public function test_refund_requests_require_admin_approval_and_keep_service_until_period_end(): void
    {
        $user = $this->customer();
        $admin = User::factory()->admin()->create();
        $plan = $this->paidPlan();
        $end = now()->addDays(10);
        $subscription = Subscription::factory()->create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'tier' => PlanTier::PLUS,
            'status' => SubscriptionStatus::ACTIVE,
            'current_period_start' => now()->subDay(),
            'current_period_end' => $end,
        ]);
        $payment = $this->payment($user, $plan, $subscription);

        $created = $this->actingAs($user)->postJson("/api/v1/me/payment-transactions/{$payment->public_id}/refund-requests", [
            'reason' => 'I no longer need this plan.',
            'amount' => 8000,
        ])->assertCreated()->assertJsonPath('data.status', 'REQUESTED')->json('data');
        $this->actingAs($user)->postJson("/api/v1/admin/refund-requests/{$created['id']}/approve", ['amount' => 5000])
            ->assertForbidden();

        $this->actingAs($admin)->postJson("/api/v1/admin/refund-requests/{$created['id']}/approve", [
            'amount' => 5000,
            'note' => 'Partial refund approved.',
        ])->assertOk()->assertJsonPath('data.status', 'APPROVED')->assertJsonPath('data.approved_amount', 5000);
        $this->assertSame(PaymentStatus::SUCCEEDED, $payment->fresh()->status);

        $this->postJson("/api/v1/admin/refund-requests/{$created['id']}/complete", [
            'provider_refund_reference' => 'manual-refund-001',
        ])->assertOk()->assertJsonPath('data.status', 'REFUNDED');
        $this->assertSame(PaymentStatus::PARTIALLY_REFUNDED, $payment->fresh()->status);
        $this->assertSame(5000, $payment->fresh()->refunded_amount);
        $this->assertSame(PlanTier::PLUS, app(PlanService::class)->tierFor($user));

        $this->travelTo($end->copy()->addSecond());
        $this->assertSame(PlanTier::FREE, app(PlanService::class)->tierFor($user));
    }

    public function test_admin_can_create_a_refund_request_for_a_customer_but_cannot_refund_without_approval(): void
    {
        $user = $this->customer();
        $admin = User::factory()->admin()->create();
        $payment = $this->payment($user, $this->paidPlan());

        $created = $this->actingAs($admin)->postJson('/api/v1/admin/refund-requests', [
            'payment_id' => $payment->public_id,
            'reason' => 'Customer contacted support.',
            'amount' => 4000,
        ])->assertCreated()->assertJsonPath('data.source', 'ADMIN')
            ->assertJsonPath('data.requested_amount', 4000)
            ->assertJsonPath('data.status', 'REQUESTED')->json('data');

        $this->actingAs($admin)->postJson("/api/v1/admin/refund-requests/{$created['id']}/complete", [
            'provider_refund_reference' => 'manual-refund-002',
        ])->assertConflict()->assertJsonPath('reason', 'refund_not_approved');
        $this->actingAs($admin)->postJson("/api/v1/admin/refund-requests/{$created['id']}/approve", ['amount' => 5000])
            ->assertConflict()->assertJsonPath('reason', 'refund_amount_invalid');
        $this->actingAs($admin)->postJson("/api/v1/admin/refund-requests/{$created['id']}/approve", ['amount' => 3000])
            ->assertOk()->assertJsonPath('data.status', 'APPROVED');
    }

    public function test_refund_requests_are_owner_scoped_and_only_one_can_be_pending_per_payment(): void
    {
        $owner = $this->customer();
        $otherUser = $this->customer();
        $payment = $this->payment($owner, $this->paidPlan());
        $url = "/api/v1/me/payment-transactions/{$payment->public_id}/refund-requests";
        $body = ['reason' => 'The plan is no longer needed.', 'amount' => 5000];

        $this->actingAs($otherUser)->postJson($url, $body)->assertNotFound();
        $this->assertDatabaseCount('refund_requests', 0);

        $this->actingAs($owner)->postJson($url, array_merge($body, ['amount' => 12000]))
            ->assertConflict()->assertJsonPath('reason', 'refund_amount_invalid');
        $this->actingAs($owner)->postJson($url, $body)->assertCreated();
        $this->actingAs($owner)->postJson($url, $body)
            ->assertConflict()->assertJsonPath('reason', 'refund_request_pending');
        $this->assertDatabaseCount('refund_requests', 1);
    }
}
