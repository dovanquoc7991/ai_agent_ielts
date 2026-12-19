<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocabulary_user_states', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('vocabulary_id')->constrained('vocabularies')->cascadeOnDelete();
            $table->boolean('is_learned')->default(false);
            $table->boolean('is_favorite')->default(false);
            $table->timestamp('learned_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'vocabulary_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vocabulary_user_states');
    }
};
