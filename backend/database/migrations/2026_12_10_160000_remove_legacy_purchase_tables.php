<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exam_attempts', function ($table) {
            $table->dropForeign(['entitlement_id']);
            $table->dropForeign(['entitlement_usage_id']);
            $table->dropColumn(['entitlement_id', 'entitlement_usage_id']);
        });

        foreach ([
            'entitlement_usages',
            'entitlement_features',
            'user_entitlements',
            'coupon_redemptions',
            'payment_events',
            'payments',
            'order_items',
            'cart_items',
            'carts',
            'orders',
            'coupon_codes',
            'package_entitlement_rules',
            'package_features',
            'packages',
        ] as $table) {
            Schema::dropIfExists($table);
        }
    }

    public function down(): void
    {
    }
};
