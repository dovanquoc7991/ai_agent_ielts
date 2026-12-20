<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exam_bundles', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('slug', 160)->unique();
            $table->string('title_en', 190);
            $table->string('title_vi', 190);
            $table->text('description_en')->nullable();
            $table->text('description_vi')->nullable();
            $table->string('thumbnail_path', 255)->nullable();
            $table->unsignedBigInteger('price_amount'); // minor units (ADR-004); 0 = free trial bundle
            $table->char('currency', 3);
            $table->unsignedSmallInteger('validity_days'); // required, >= 1 (service rule)
            $table->string('status', 16)->default('DRAFT'); // BundleStatus
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();

            $table->index(['status', 'position']); // shop listing
        });

        Schema::create('exam_bundle_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_bundle_id')->constrained('exam_bundles')->restrictOnDelete();
            $table->foreignId('exam_set_id')->constrained('exam_sets')->restrictOnDelete();
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamp('added_at')->useCurrent();
            $table->timestamp('removed_at')->nullable(); // soft removal; the row is re-activated on re-add

            $table->unique(['exam_bundle_id', 'exam_set_id']);
            $table->index(['exam_set_id', 'exam_bundle_id']); // access check and "bundles containing this set"
        });

        Schema::create('exam_bundle_grants', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('exam_bundle_id')->constrained('exam_bundles')->restrictOnDelete();
            $table->string('source', 16); // GrantSource: PURCHASE, TRIAL, ADMIN
            $table->foreignId('payment_transaction_id')->nullable()->unique()->constrained('payment_transactions')->restrictOnDelete();
            $table->timestamp('starts_at');
            $table->timestamp('expires_at');
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'exam_bundle_id', 'expires_at']); // user active grants and duplicate-grant check
            $table->index('expires_at'); // expiry sweeps and reminders
        });
    }

    public function down(): void {}
};
