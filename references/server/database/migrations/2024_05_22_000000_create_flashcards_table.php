<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('flashcards', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->string('word');
            $table->text('definition'); // Sử dụng text cho định nghĩa dài
            $table->text('example')->nullable();
            $table->boolean('mastered')->default(false);
            $table->string('difficulty')->default('medium'); // easy, medium, hard
            $table->timestamp('last_reviewed')->nullable();
            $table->integer('review_count')->default(0);
            $table->float('accuracy')->default(0);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('flashcards');
    }
};