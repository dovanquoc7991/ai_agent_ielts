<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One row per spelling item the learner got wrong (deduplicated by what must be typed). Practising it again
        // and answering right sets `resolved_at`; missing it again clears it.
        Schema::create('spell_mistakes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('category', 16);
            $table->string('expected', 190);
            $table->unsignedTinyInteger('level');
            $table->json('script');
            $table->json('answer_key'); // server only, like spell_items.answer_key
            $table->unsignedSmallInteger('miss_count')->default(1);
            $table->timestamp('last_missed_at');
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'category', 'expected']);
            $table->index(['user_id', 'resolved_at', 'last_missed_at']);
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
