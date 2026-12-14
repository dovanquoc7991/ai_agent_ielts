<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* XP leaderboard (ADR-021): ranked XP on the existing summary tables. Additive, forward-only.
   Existing rows are filled by 2026_12_23_100200_backfill_leaderboard_ranked_xp. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_activity', function (Blueprint $table) {
            $table->unsignedInteger('ranked_xp')->default(0);
            $table->timestamp('ranked_at')->nullable(); // when ranked_xp last increased (tie break)

            $table->index(['day_key', 'ranked_xp']); // day and week boards: every learner of a date (range)
        });

        Schema::table('user_gamification', function (Blueprint $table) {
            $table->unsignedBigInteger('ranked_xp_total')->default(0);
            $table->timestamp('ranked_at')->nullable();
            $table->ulid('leaderboard_key')->nullable()->unique(); // random public key; never the user id
        });
    }

    public function down(): void {}
};
