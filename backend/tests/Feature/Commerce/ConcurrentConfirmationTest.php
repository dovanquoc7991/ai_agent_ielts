<?php

namespace Tests\Feature\Commerce;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Package;
use App\Models\Payment;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementPlan;
use App\Services\Payments\PaymentConfirmationContext;
use App\Services\Payments\PaymentConfirmationService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Regression for the InnoDB snapshot bug: two confirmations for the same user running at the same time must
 * still queue their subscriptions one after the other.
 *
 * Needs REAL commits on two MySQL connections, so it does not use RefreshDatabase (which hides commits in a
 * transaction). It cleans every table it touches afterwards so the other tests start from an empty schema.
 */
class ConcurrentConfirmationTest extends TestCase
{
    private const SECOND = 'mysql_second';

    private string $defaultConnection;

    protected function setUp(): void
    {
        parent::setUp();
        $this->defaultConnection = config('database.default');
        if (! Schema::hasTable('user_entitlements')) {
            $this->artisan('migrate', ['--force' => true]);
        }
        config(['database.connections.'.self::SECOND => config('database.connections.'.$this->defaultConnection)]);
    }

    protected function tearDown(): void
    {
        DB::purge(self::SECOND);
        DB::setDefaultConnection($this->defaultConnection);
        Schema::disableForeignKeyConstraints();
        foreach (['entitlement_usages', 'entitlement_features', 'user_entitlements', 'payment_events', 'payments',
            'coupon_redemptions', 'order_items', 'orders', 'package_features', 'package_entitlement_rules',
            'packages', 'audit_logs', 'users'] as $table) {
            DB::table($table)->truncate();
        }
        Schema::enableForeignKeyConstraints();
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function pendingMonthlyOrder(User $user, Package $package): Payment
    {
        $order = Order::factory()->create(['user_id' => $user->id, 'status' => OrderStatus::PENDING, 'payment_status' => PaymentStatus::PENDING]);
        OrderItem::factory()->create([
            'order_id' => $order->id, 'package_id' => $package->id, 'quantity' => 1,
            'entitlement_plan' => EntitlementPlan::fromPackage($package->load('features')),
        ]);

        return Payment::factory()->create(['order_id' => $order->id, 'user_id' => $user->id, 'status' => PaymentStatus::PENDING, 'provider' => 'manual']);
    }

    private function ctx(): PaymentConfirmationContext
    {
        return new PaymentConfirmationContext(source: PaymentConfirmationContext::SOURCE_ADMIN, actor: null);
    }

    public function test_concurrent_confirmations_queue_subscriptions_instead_of_overlapping(): void
    {
        Carbon::setTestNow('2027-03-01 09:00:00');
        $user = User::factory()->create();
        $monthly = Package::factory()->monthly()->create();
        $paymentA = $this->pendingMonthlyOrder($user, $monthly);
        $paymentB = $this->pendingMonthlyOrder($user, $monthly);

        // Confirmation B starts first: its transaction takes its snapshot before A commits.
        $second = DB::connection(self::SECOND);
        $second->beginTransaction();
        $second->table('user_entitlements')->count();

        // Confirmation A runs to completion and commits on the default connection.
        app(PaymentConfirmationService::class)->confirmPaid($paymentA->id, $this->ctx());

        // Confirmation B continues inside its old snapshot.
        DB::setDefaultConnection(self::SECOND);
        try {
            app(PaymentConfirmationService::class)->confirmPaid($paymentB->id, $this->ctx());
            $second->commit();
        } finally {
            DB::setDefaultConnection($this->defaultConnection);
        }

        $byPayment = fn (Payment $p) => UserEntitlement::query()
            ->whereIn('order_item_id', OrderItem::query()->where('order_id', $p->order_id)->select('id'))->firstOrFail();
        $a = $byPayment($paymentA);
        $b = $byPayment($paymentB);

        $this->assertSame('2027-03-01 09:00:00', $a->starts_at->toDateTimeString());
        $this->assertSame('2027-04-01 09:00:00', $b->starts_at->toDateTimeString(), 'B must queue after A, not overlap it');
        $this->assertSame('2027-05-01 09:00:00', $b->expires_at->toDateTimeString());
    }
}
