<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Admin-editable runtime settings (first use: AI resources, so an operator does not have to edit .env).
 * A row overrides the config/.env default; no row means the default applies. Secret values are stored encrypted.
 * Forward-only and additive.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app_settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 100)->unique();
            $table->text('value')->nullable(); // plain text, or Crypt ciphertext when is_secret
            $table->boolean('is_secret')->default(false);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        // Forward-only migration (see docs/database/SCHEMA.md).
    }
};
