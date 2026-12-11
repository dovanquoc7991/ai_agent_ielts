<?php

namespace Tests\Feature\Subscriptions;

use App\Enums\PlanTier;
use App\Enums\SubscriptionStatus;
use App\Models\Subscription;
use App\Models\SubscriptionPlan;
use App\Models\User;
use Database\Seeders\SubscriptionPlanSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class SubscriptionSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_columns_exist(): void
    {
        $this->assertTrue(Schema::hasColumns('subscription_plans', ['id', 'code', 'tier', 'name', 'billing_interval',
            'price_amount', 'currency', 'status', 'display_order', 'created_at', 'updated_at']));
        $this->assertTrue(Schema::hasColumns('subscriptions', ['id', 'user_id', 'plan_id', 'tier', 'status',
            'current_period_start', 'current_period_end', 'cancel_at_period_end', 'canceled_at', 'provider',
            'provider_ref', 'created_at', 'updated_at']));
    }

    public function test_payment_and_refund_columns_exist(): void
    {
        $this->assertTrue(Schema::hasColumns('payment_transactions', [
            'id', 'public_id', 'user_id', 'subscription_plan_id', 'subscription_id', 'provider', 'provider_method',
            'status', 'amount', 'currency', 'merchant_order_id', 'provider_transaction_id', 'idempotency_key',
            'checkout_url', 'expires_at', 'paid_at', 'refunded_amount', 'created_at', 'updated_at',
        ]));
        $this->assertTrue(Schema::hasColumns('refund_requests', [
            'id', 'public_id', 'payment_transaction_id', 'user_id', 'requested_by', 'source', 'status', 'reason',
            'requested_amount', 'approved_amount', 'reviewed_by', 'reviewed_at', 'admin_note',
            'provider_refund_reference', 'refunded_at', 'created_at', 'updated_at',
        ]));
    }

    public function test_plan_code_is_unique(): void
    {
        SubscriptionPlan::factory()->create(['code' => 'dup']);

        $this->expectException(QueryException::class);
        SubscriptionPlan::factory()->create(['code' => 'dup']);
    }

    public function test_provider_ref_is_unique_but_null_refs_may_repeat(): void
    {
        Subscription::factory()->count(2)->create();
        Subscription::factory()->create(['provider' => 'stripe', 'provider_ref' => 'sub_1']);

        $this->expectException(QueryException::class);
        Subscription::factory()->create(['provider' => 'stripe', 'provider_ref' => 'sub_1']);
    }

    public function test_plan_in_use_cannot_be_deleted_and_user_delete_cascades(): void
    {
        $sub = Subscription::factory()->create();

        try {
            $sub->plan->delete();
            $this->fail('Plan delete should be restricted.');
        } catch (QueryException) {
            // expected
        }

        $sub->user->forceDelete();
        $this->assertDatabaseMissing('subscriptions', ['id' => $sub->id]);
    }

    public function test_casts_and_current_scope(): void
    {
        $user = User::factory()->create();
        $current = Subscription::factory()->for($user)->create();
        Subscription::factory()->for($user)->expired()->create();

        $this->assertSame(PlanTier::PLUS, $current->fresh()->tier);
        $this->assertSame(SubscriptionStatus::ACTIVE, $current->fresh()->status);
        $this->assertSame([$current->id], Subscription::where('user_id', $user->id)->current()->pluck('id')->all());
    }

    public function test_seeder_is_idempotent_and_matches_tiers(): void
    {
        $this->seed(SubscriptionPlanSeeder::class);
        $this->seed(SubscriptionPlanSeeder::class);

        $this->assertSame(9, SubscriptionPlan::count());
        $this->assertSame(0, SubscriptionPlan::where('code', 'basic')->value('price_amount'));
        $this->assertSame(PlanTier::FREE, SubscriptionPlan::where('code', 'basic')->first()->tier);
        $this->assertSame(PlanTier::PREMIUM, SubscriptionPlan::where('code', 'premium-yearly')->first()->tier);
        $this->assertSame(99000, SubscriptionPlan::where('code', 'plus-monthly-vnd')->value('price_amount'));
    }
}
