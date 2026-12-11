<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Vocabulary Track VT-4, Listening Spelling and Numbers Lab (DRAFT, docs/architecture/VOCABULARY_ARCHITECTURE.md 1.6). Additive, forward-only.
   The architecture lists the confusion log/summary and levels under VT-4/VT-5 phases; the PO asked for all six tables in this migration. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('spell_pool_entries', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('category', 16);
            $table->string('value', 120);
            $table->json('locale_tags');
            $table->unsignedTinyInteger('difficulty');
            $table->string('spoken_hint', 120)->nullable();
            $table->json('clip_refs')->nullable();
            $table->boolean('enabled')->default(true);
            $table->string('source', 160);
            $table->string('licence', 80);
            $table->timestamps();

            $table->unique(['category', 'value']);
            $table->index(['category', 'enabled', 'difficulty']);
        });

        Schema::create('spell_sessions', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('mode', 12);
            $table->string('category', 16);
            $table->unsignedTinyInteger('level');
            $table->string('accent', 8);
            $table->bigInteger('seed');
            $table->unsignedSmallInteger('generator_version');
            $table->unsignedSmallInteger('item_count');
            $table->string('status', 12)->default('ACTIVE');
            $table->unsignedSmallInteger('correct_count')->nullable();
            $table->unsignedTinyInteger('score_pct')->nullable();
            $table->dateTime('started_at');
            $table->dateTime('submitted_at')->nullable();
            $table->dateTime('expires_at');

            $table->index(['user_id', 'started_at']);
            $table->index(['status', 'expires_at']);
        });

        Schema::create('spell_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('spell_sessions')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('category', 16);
            $table->json('script');
            // Server only: never returned before submit.
            $table->json('answer_key');
            $table->string('answer_given', 300)->nullable();
            $table->boolean('is_correct')->nullable();
            $table->json('diff')->nullable();
            $table->json('error_tags')->nullable();
            $table->unsignedTinyInteger('plays')->default(0);
            $table->unsignedInteger('response_ms')->nullable();

            $table->unique(['session_id', 'position']);
        });

        Schema::create('spell_confusions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // The log outlives nothing but the account: deleting an item only detaches it.
            $table->foreignId('session_item_id')->nullable()->constrained('spell_items')->nullOnDelete();
            $table->string('kind', 12);
            $table->string('expected', 8);
            $table->string('actual', 8)->nullable();
            $table->string('category', 16);
            $table->dateTime('occurred_at');

            $table->index(['user_id', 'occurred_at']);
        });

        Schema::create('spell_confusion_stats', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 12);
            $table->string('expected', 8);
            // Part of the primary key, so not nullable: '' stands for a missed character (the log uses null).
            $table->string('actual', 8)->default('');
            $table->unsignedInteger('count')->default(0);
            $table->dateTime('last_at');

            $table->primary(['user_id', 'kind', 'expected', 'actual']);
            $table->index(['user_id', 'count']);
        });

        Schema::create('spell_levels', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('category', 16);
            $table->unsignedTinyInteger('level');
            $table->unsignedTinyInteger('recent_pct');
            $table->timestamp('updated_at')->nullable();

            $table->primary(['user_id', 'category']);
        });
    }

    public function down(): void {}
};
