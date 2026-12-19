<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocabularies', function (Blueprint $table) {
            $table->id();
            $table->string('term')->index();
            $table->string('type')->default('word');
            $table->string('ipa')->nullable();
            $table->string('part_of_speech')->nullable();
            $table->text('definition_en')->nullable();
            $table->text('meaning_vi')->nullable();
            $table->string('level', 2)->nullable()->index();
            $table->string('topic')->nullable()->index();
            $table->json('synonyms')->nullable();
            $table->json('antonyms')->nullable();
            $table->json('collocations')->nullable();
            $table->json('related_phrases')->nullable();
            $table->text('usage_note')->nullable();
            $table->string('creation_mode')->default('manual');
            $table->string('status')->default('draft')->index();
            $table->timestamp('published_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vocabularies');
    }
};
