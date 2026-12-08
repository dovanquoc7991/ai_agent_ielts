<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Vocabulary Track VT-1, global word bank (DRAFT, docs/architecture/VOCABULARY_ARCHITECTURE.md 1.2). Additive, forward-only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vocab_words', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('headword', 120);
            $table->string('headword_key', 120);
            $table->string('pos', 24);
            $table->string('ipa_uk', 80)->nullable();
            $table->string('ipa_us', 80)->nullable();
            $table->string('cefr', 2)->nullable();
            $table->decimal('band_min', 2, 1)->nullable();
            $table->decimal('band_max', 2, 1)->nullable();
            $table->unsignedInteger('frequency_rank')->nullable();
            $table->json('word_family')->nullable();
            $table->string('usage_note_en', 300)->nullable();
            $table->string('usage_note_vi', 300)->nullable();
            $table->foreignId('audio_uk_asset_id')->nullable()->constrained('media_assets')->restrictOnDelete();
            $table->foreignId('audio_us_asset_id')->nullable()->constrained('media_assets')->restrictOnDelete();
            $table->string('status', 16)->default('DRAFT');
            $table->string('source', 160);
            $table->string('licence', 80);
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['headword_key', 'pos']);
            $table->index(['status', 'headword_key']);
            $table->index(['cefr', 'status']);
        });

        Schema::create('vocab_senses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('word_id')->constrained('vocab_words')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->text('definition_en');
            $table->text('meaning_vi');
            $table->string('example_en', 300)->nullable();
            $table->string('example_vi', 300)->nullable();
            $table->json('collocations')->nullable();
            $table->json('synonyms')->nullable();
            $table->json('antonyms')->nullable();

            $table->index(['word_id', 'position']);
        });

        Schema::create('vocab_topics', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 60)->unique();
            $table->string('name_en', 80);
            $table->string('name_vi', 80);
            $table->unsignedSmallInteger('position')->default(0);
        });

        Schema::create('vocab_word_topic', function (Blueprint $table) {
            $table->foreignId('word_id')->constrained('vocab_words')->cascadeOnDelete();
            $table->foreignId('topic_id')->constrained('vocab_topics')->cascadeOnDelete();

            $table->primary(['topic_id', 'word_id']);
            // index(word_id) is created implicitly by the word_id foreign key.
        });

        Schema::create('vocab_decks', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('owner_user_id')->nullable()->constrained('users')->cascadeOnDelete();
            $table->string('title', 120);
            $table->string('description', 500)->nullable();
            $table->foreignId('topic_id')->nullable()->constrained('vocab_topics')->nullOnDelete();
            $table->string('level', 2)->nullable();
            $table->string('status', 16)->default('DRAFT');
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
            $table->softDeletes();

            $table->index(['owner_user_id', 'status']);
            $table->index(['status', 'topic_id']);
        });
    }

    public function down(): void {}
};
