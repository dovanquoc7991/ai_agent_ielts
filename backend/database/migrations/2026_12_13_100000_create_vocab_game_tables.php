<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Vocabulary Track VT-3, games and gamification ledger (DRAFT, docs/architecture/VOCABULARY_ARCHITECTURE.md 1.5, 1.7, 8). Additive, forward-only.
   Streak and freezes are derived from daily_activity and exam attempts (8.2), so no streak columns exist. user_badges/user_quests are deferred to VT-5. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('game_sessions', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('game', 24);
            $table->string('difficulty', 8);
            $table->string('source_kind', 12);
            $table->string('source_ref', 40)->nullable();
            $table->bigInteger('seed');
            $table->string('status', 12)->default('ACTIVE');
            $table->unsignedSmallInteger('round_count');
            $table->unsignedSmallInteger('correct_count')->nullable();
            $table->integer('score')->nullable();
            $table->unsignedInteger('duration_ms')->nullable();
            $table->unsignedInteger('xp_awarded')->default(0);
            $table->dateTime('started_at');
            $table->dateTime('finished_at')->nullable();
            $table->dateTime('expires_at');

            $table->index(['user_id', 'game', 'finished_at']);
            $table->index(['status', 'expires_at']);
        });

        Schema::create('game_rounds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('game_sessions')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            // Round history outlives a removed word; account deletion still cascades through the session.
            $table->foreignId('user_word_id')->nullable()->constrained('user_words')->nullOnDelete();
            $table->foreignId('word_id')->nullable()->constrained('vocab_words')->nullOnDelete();
            $table->json('payload');
            $table->json('response')->nullable();
            $table->boolean('is_correct')->nullable();
            $table->unsignedInteger('response_ms')->nullable();

            $table->unique(['session_id', 'position']);
            // index(user_word_id) and index(word_id) are created implicitly by the foreign keys.
        });

        Schema::create('xp_ledger', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('event_type', 24);
            $table->string('source_ref', 40);
            // Always > 0: enforced by the application (never writes negatives); unsigned blocks negatives at the database.
            $table->unsignedInteger('delta');
            $table->string('dedupe_key', 80);
            $table->date('day_key');
            $table->timestamp('created_at')->useCurrent();

            $table->unique(['user_id', 'dedupe_key']);
            $table->index(['user_id', 'day_key']);
        });

        Schema::create('daily_activity', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('day_key');
            $table->unsignedSmallInteger('reviews')->default(0);
            $table->unsignedSmallInteger('game_rounds')->default(0);
            $table->unsignedSmallInteger('lab_sessions')->default(0);
            $table->unsignedInteger('xp')->default(0);
            $table->boolean('goal_met')->default(false);

            $table->primary(['user_id', 'day_key']);
        });

        Schema::create('user_gamification', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('xp_total')->default(0);
            $table->unsignedSmallInteger('level')->default(1);
            $table->timestamp('updated_at')->nullable();
        });
    }

    public function down(): void {}
};
