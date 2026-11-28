<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('packages', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 160)->unique();
            $table->string('name', 160);
            $table->string('short_description', 300);
            $table->text('description')->nullable();
            $table->string('type', 24);
            $table->unsignedBigInteger('price_amount');
            $table->unsignedBigInteger('original_price_amount')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->unsignedInteger('tests_total')->nullable();
            $table->boolean('unlimited_tests')->default(false);
            $table->unsignedSmallInteger('validity_value')->nullable();
            $table->string('validity_unit', 8)->nullable();
            $table->boolean('expires_with_duration')->default(true);
            $table->text('usage_restrictions')->nullable();
            $table->string('status', 16)->default('DRAFT');
            $table->boolean('is_featured')->default(false);
            $table->integer('display_order')->default(0);
            $table->unsignedTinyInteger('max_quantity_per_order')->default(1);
            $table->string('meta_title')->nullable();
            $table->string('meta_description')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['status', 'deleted_at', 'display_order']);
            $table->index(['is_featured', 'status']);
            $table->index(['type', 'status']);
            $table->index('price_amount');
        });

        Schema::create('package_features', function (Blueprint $table) {
            $table->id();
            $table->foreignId('package_id')->constrained()->cascadeOnDelete();
            $table->string('label', 200);
            $table->string('feature_key', 48)->nullable();
            $table->integer('sort_order')->default(0);
            $table->boolean('is_highlight')->default(false);
            $table->timestamps();

            $table->index(['package_id', 'sort_order']);
        });

        Schema::create('package_entitlement_rules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('package_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 24);
            $table->json('config')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
