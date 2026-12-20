<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exam_sets', function (Blueprint $table) {
            $table->boolean('sale_only')->default(false);
        });

        Schema::table('exam_attempts', function (Blueprint $table) {
            $table->foreignId('bundle_grant_id')->nullable()->constrained('exam_bundle_grants')->nullOnDelete();
        });

        // A payment now pays for a plan OR a bundle (exactly one, enforced by the service).
        // The existing plan FK stays restrict; only nullability changes.
        Schema::table('payment_transactions', function (Blueprint $table) {
            $table->unsignedBigInteger('subscription_plan_id')->nullable()->change();
            $table->foreignId('exam_bundle_id')->nullable()->constrained('exam_bundles')->restrictOnDelete();
        });
    }

    public function down(): void {}
};
