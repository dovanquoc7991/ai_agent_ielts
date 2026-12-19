<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocabulary_examples', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vocabulary_id')->constrained('vocabularies')->cascadeOnDelete();
            $table->text('sentence');
            $table->text('translation_vi')->nullable();
            $table->string('highlight')->nullable();
            $table->string('source')->default('manual');
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();

            $table->index(['vocabulary_id', 'position']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vocabulary_examples');
    }
};
