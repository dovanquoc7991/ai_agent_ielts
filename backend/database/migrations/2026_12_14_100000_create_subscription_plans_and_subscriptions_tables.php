<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Subscription plans and per-user subscriptions (DRAFT, replaces the order/package purchase model). Additive and
 * forward-only: legacy commerce and entitlement tables are untouched. Money is integer minor units (ADR-004).
 * tier values come from App\Enums\PlanTier; FREE exists only as the free plan row, never as a subscription.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('subscription_plans', function (Blueprint $table) {
            $table->id();
            $table->string('code', 64)->unique();
            $table->string('tier', 16);
            $table->string('name', 120);
            $table->string('billing_interval', 16)->nullable(); // MONTHLY | YEARLY; null for the free plan
            $table->unsignedBigInteger('price_amount')->default(0);
            $table->char('currency', 3)->default('USD');
            $table->string('status', 16)->default('ACTIVE'); // App\Enums\PackageStatus
            $table->unsignedSmallInteger('display_order')->default(0);
            $table->timestamps();

            $table->index(['status', 'display_order']);
        });

        Schema::create('subscriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('plan_id')->constrained('subscription_plans')->restrictOnDelete();
            $table->string('tier', 16); // snapshot of the plan tier at subscription time
            $table->string('status', 16); // ACTIVE | CANCELED | EXPIRED
            $table->timestamp('current_period_start');
            $table->timestamp('current_period_end');
            $table->boolean('cancel_at_period_end')->default(false);
            $table->timestamp('canceled_at')->nullable();
            $table->string('provider', 32)->nullable();
            $table->string('provider_ref', 128)->nullable();
            $table->timestamps();

            // Active subscription of a user at a given time, and the expiry sweep.
            $table->index(['user_id', 'status', 'current_period_end']);
            $table->index(['status', 'current_period_end']);
            $table->unique(['provider', 'provider_ref']);
        });
    }

    public function down(): void {}
};
