<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* XP leaderboard (ADR-021). `week_start` is the local Monday. Additive, forward-only. */
return new class extends Migration
{
    public function up(): void
    {
        // One row per closed week: inserting it claims the close, so a week is closed once.
        Schema::create('leaderboard_weeks', function (Blueprint $table) {
            $table->date('week_start')->primary();
            $table->timestamp('closed_at')->useCurrent();
        });

        Schema::create('leaderboard_week_results', function (Blueprint $table) {
            $table->date('week_start');
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('position');
            $table->unsignedInteger('xp');

            $table->primary(['week_start', 'user_id']);
            $table->unique(['week_start', 'position']);
        });
    }

    public function down(): void {}
};
