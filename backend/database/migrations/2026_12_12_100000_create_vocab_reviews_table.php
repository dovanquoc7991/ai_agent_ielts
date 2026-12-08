<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Vocabulary Track VT-2, append-only review log (DRAFT, docs/architecture/VOCABULARY_ARCHITECTURE.md 1.4). Additive, forward-only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocab_reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_word_id')->constrained('user_words')->cascadeOnDelete();
            $table->char('client_event_id', 26);
            $table->string('source', 12);
            $table->string('rating', 5);
            $table->unsignedTinyInteger('box_before');
            $table->unsignedTinyInteger('box_after');
            $table->date('due_after')->nullable();
            $table->date('day_key');
            $table->dateTime('reviewed_at');
            $table->dateTime('client_reviewed_at')->nullable();
            $table->dateTime('received_at');
            $table->unsignedInteger('latency_ms')->nullable();
            $table->boolean('applied')->default(true);

            $table->unique(['user_id', 'client_event_id']);
            $table->index(['user_id', 'day_key']);
            $table->index(['user_word_id', 'reviewed_at']);
        });
    }

    public function down(): void {}
};
