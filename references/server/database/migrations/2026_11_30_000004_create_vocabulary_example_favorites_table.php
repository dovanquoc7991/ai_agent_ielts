<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocabulary_example_favorites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('vocabulary_example_id')->constrained('vocabulary_examples')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['user_id', 'vocabulary_example_id'], 'vocab_example_fav_user_example_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vocabulary_example_favorites');
    }
};
