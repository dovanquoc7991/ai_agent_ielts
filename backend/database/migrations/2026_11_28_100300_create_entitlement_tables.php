<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_entitlements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('order_item_id')->nullable()->constrained('order_items')->restrictOnDelete();
            $table->unsignedSmallInteger('sequence')->default(1);
            $table->foreignId('package_id')->nullable()->constrained()->nullOnDelete();
            $table->string('source', 24);
            $table->string('kind', 24);
            $table->string('status', 16)->default('ACTIVE');
            $table->unsignedInteger('tests_total')->nullable();
            $table->unsignedInteger('tests_used')->default(0);
            $table->boolean('is_unlimited_tests')->default(false);
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->string('revoke_reason')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->unique(['order_item_id', 'sequence']);
            $table->index(['user_id', 'status', 'expires_at']);
            $table->index(['expires_at', 'status']);
        });

        Schema::create('entitlement_features', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_entitlement_id')->constrained('user_entitlements')->cascadeOnDelete();
            $table->string('feature_key', 48);
            $table->timestamps();

            $table->unique(['user_entitlement_id', 'feature_key']);
            $table->index('feature_key');
        });

        Schema::create('entitlement_usages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_entitlement_id')->constrained('user_entitlements')->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->string('feature_key', 48);
            $table->string('usage_type', 24);
            $table->unsignedInteger('quantity')->default(1);
            $table->string('reference_type', 64)->nullable();
            $table->unsignedBigInteger('reference_id')->nullable();
            $table->string('idempotency_key', 100)->nullable();
            $table->timestamp('created_at')->nullable();

            $table->unique(['user_entitlement_id', 'idempotency_key']);
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
