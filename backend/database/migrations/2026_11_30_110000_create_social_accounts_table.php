<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Additive: OAuth identities (Google/Facebook sign-in) linked to users.
 * One row per (provider, provider user id); a user has at most one account per provider.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('social_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('provider', 20); // google | facebook (lowercase)
            $table->string('provider_user_id', 191);
            $table->string('email', 254)->nullable(); // email reported by the provider at link time
            $table->timestamps();

            $table->unique(['provider', 'provider_user_id']);
            // Leftmost user_id also serves the user_id FK and "list a user's accounts" lookups,
            // so no separate user_id index is needed.
            $table->unique(['user_id', 'provider']);
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
