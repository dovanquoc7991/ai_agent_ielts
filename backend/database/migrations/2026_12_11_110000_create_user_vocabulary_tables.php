<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Vocabulary Track VT-1, per-learner tables (DRAFT, docs/architecture/VOCABULARY_ARCHITECTURE.md 1.2, 1.3, 1.7). Additive, forward-only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_words', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('word_id')->nullable()->constrained('vocab_words')->restrictOnDelete();
            $table->string('term', 120);
            $table->string('term_key', 120);
            // NOT NULL default '' (a missing part of speech is stored as '') so unique(user_id, term_key, pos) also rejects duplicates without one.
            $table->string('pos', 24)->default('');
            $table->text('meaning')->nullable();
            $table->string('example', 300)->nullable();
            $table->string('note', 300)->nullable();
            $table->string('source', 24);
            $table->json('source_ref')->nullable();
            $table->string('context_sentence', 300)->nullable();
            $table->string('state', 12)->default('NEW');
            $table->unsignedTinyInteger('box')->default(0);
            $table->date('due_on')->nullable();
            $table->unsignedInteger('reps')->default(0);
            $table->unsignedInteger('lapses')->default(0);
            $table->unsignedSmallInteger('consecutive_correct')->default(0);
            $table->date('last_failed_on')->nullable();
            $table->dateTime('last_reviewed_at')->nullable();
            $table->boolean('leech')->default(false);
            $table->boolean('suspended')->default(false);
            $table->unsignedInteger('times_correct')->default(0);
            $table->unsignedInteger('times_wrong')->default(0);
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['user_id', 'term_key', 'pos']);
            $table->index(['user_id', 'suspended', 'due_on']);
            $table->index(['user_id', 'state']);
            $table->index(['user_id', 'leech']);
            // index(word_id) is created implicitly by the word_id foreign key.
        });

        Schema::create('vocab_deck_words', function (Blueprint $table) {
            $table->id();
            $table->foreignId('deck_id')->constrained('vocab_decks')->cascadeOnDelete();
            $table->foreignId('word_id')->nullable()->constrained('vocab_words')->cascadeOnDelete();
            $table->foreignId('user_word_id')->nullable()->constrained('user_words')->cascadeOnDelete();
            $table->unsignedInteger('position')->default(0);

            $table->unique(['deck_id', 'word_id']);
            $table->unique(['deck_id', 'user_word_id']);
            // index(word_id) and index(user_word_id) are created implicitly by the foreign keys.
        });

        Schema::create('user_learning_settings', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('daily_new_cards')->default(10);
            $table->string('accent', 8)->default('en-GB');
            $table->boolean('show_vi')->default(true);
            $table->boolean('sound')->default(true);
            $table->decimal('speech_rate', 2, 1)->default(1.0);
            $table->timestamps();
        });
    }

    public function down(): void {}
};
