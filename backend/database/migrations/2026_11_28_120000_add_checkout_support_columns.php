<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Sprint 4 (additive only): checkout idempotency and a short human order number on orders, processing result on
 * the payment event ledger, and read-path indexes for the order, payment and usage queries.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            // Short human reference ("ORD-" + 8 uppercase alphanumerics); also the manual payment reference.
            $table->string('number', 16)->nullable()->after('public_id');
            $table->timestamp('refunded_at')->nullable()->after('cancelled_at');
            // Client Idempotency-Key header; unique per user so a retried checkout maps to ONE order.
            $table->string('idempotency_key', 100)->nullable()->after('ip_address');
            // sha256 of the request parameters that created the order (detects key reuse with other params).
            $table->string('idempotency_fingerprint', 64)->nullable()->after('idempotency_key');

            $table->unique('number');
            $table->unique(['user_id', 'idempotency_key']);
            $table->index('coupon_code_id');
        });

        // Backfill numbers for orders created before this migration (dev data only; no-op on an empty table).
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        DB::table('orders')->whereNull('number')->orderBy('id')->select('id')->each(function ($row) use ($alphabet) {
            do {
                $n = 'ORD-';
                for ($i = 0; $i < 8; $i++) {
                    $n .= $alphabet[random_int(0, strlen($alphabet) - 1)];
                }
            } while (DB::table('orders')->where('number', $n)->exists());
            DB::table('orders')->where('id', $row->id)->update(['number' => $n]);
        });

        Schema::table('payment_events', function (Blueprint $table) {
            // processed | ignored | needs_review (what the confirmation service did with the event).
            $table->string('result', 24)->nullable()->after('signature_valid');
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->index('order_id');
            $table->index('package_id');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->index('order_id');
        });

        Schema::table('entitlement_usages', function (Blueprint $table) {
            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
