<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* IELTS vocabulary roadmap (DRAFT): practice sessions and quizzes a learner has finished in a system deck. Additive. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocab_deck_steps', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('deck_id')->constrained('vocab_decks')->cascadeOnDelete();
            $table->string('kind', 8);
            $table->unsignedSmallInteger('number');
            $table->unsignedSmallInteger('best_correct');
            $table->unsignedSmallInteger('total');
            $table->dateTime('completed_at');
            $table->timestamps();

            $table->unique(['user_id', 'deck_id', 'kind', 'number']);
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
