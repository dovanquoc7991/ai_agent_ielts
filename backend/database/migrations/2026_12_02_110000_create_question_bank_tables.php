<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 7 (Phase 2): central question bank, content side only.
 * Design: docs/architecture/QUESTION_BANK_DESIGN.md (ADR-015). Enum-like columns are strings backed by PHP
 * enums in the app (no DB ENUM). JSON payloads are validated per question type at the application level.
 * Answer keys live in `question_answers`, never in `questions`/`question_groups` payloads.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('media_assets', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('kind', 16); // AUDIO, IMAGE, DIAGRAM
            $table->string('disk', 32);
            $table->string('path'); // generated name, never user input
            $table->string('mime_type', 100);
            $table->unsignedBigInteger('size_bytes');
            $table->unsignedInteger('duration_ms')->nullable();
            $table->unsignedInteger('width')->nullable();
            $table->unsignedInteger('height')->nullable();
            $table->char('sha256', 64);
            $table->string('original_name', 190)->nullable(); // display only
            $table->json('alt_text')->nullable(); // {en, vi}
            $table->string('status', 16)->default('UPLOADED'); // UPLOADED, READY, REJECTED
            $table->string('source', 190)->nullable(); // QB-10 content origin
            $table->timestamp('original_content_confirmed_at')->nullable();
            $table->foreignId('original_content_confirmed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->foreignId('uploaded_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->unique(['disk', 'path']);
            $table->index('sha256');
            $table->index(['kind', 'status']);
        });

        Schema::create('passages', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            // public_id of the first revision (known at insert, so no insert-then-update); groups all revisions.
            $table->string('lineage_id', 26);
            $table->unsignedSmallInteger('revision')->default(1);
            $table->string('skill', 16); // LISTENING, READING
            $table->string('module', 24); // ACADEMIC, GENERAL_TRAINING, BOTH
            $table->string('title', 190);
            $table->mediumText('body')->nullable(); // sanitized Reading text
            $table->foreignId('audio_asset_id')->nullable()->constrained('media_assets')->restrictOnDelete();
            $table->mediumText('transcript')->nullable(); // admin and post-result only
            $table->string('status', 16)->default('DRAFT'); // DRAFT, READY, ARCHIVED
            $table->timestamp('frozen_at')->nullable();
            $table->string('source', 190)->nullable(); // QB-10 content origin
            $table->timestamp('original_content_confirmed_at')->nullable();
            $table->foreignId('original_content_confirmed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->unique(['lineage_id', 'revision']);
            $table->index(['skill', 'module', 'status']);
        });

        Schema::create('question_groups', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('lineage_id', 26);
            $table->unsignedSmallInteger('revision')->default(1);
            $table->string('skill', 16); // LISTENING, READING, WRITING, SPEAKING
            $table->string('module', 24); // ACADEMIC, GENERAL_TRAINING, BOTH
            $table->string('question_type', 40); // PHP enum QuestionType
            $table->foreignId('passage_id')->nullable()->constrained('passages')->restrictOnDelete();
            $table->string('title', 190);
            $table->text('instruction')->nullable();
            $table->json('payload'); // group-level typed payload, never contains keys
            $table->string('scoring_mode', 24)->default('ORDERED'); // ORDERED, UNORDERED_SET
            $table->string('status', 16)->default('DRAFT'); // DRAFT, READY, ARCHIVED
            $table->timestamp('frozen_at')->nullable();
            $table->string('source', 190)->nullable(); // QB-10 content origin
            $table->timestamp('original_content_confirmed_at')->nullable();
            $table->foreignId('original_content_confirmed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->unique(['lineage_id', 'revision']);
            $table->index(['skill', 'question_type', 'module', 'status']);
        });

        Schema::create('questions', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique(); // referenced by student answer payloads in later sprints
            $table->foreignId('question_group_id')->constrained('question_groups')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->unsignedTinyInteger('marks')->default(1);
            $table->json('payload'); // typed prompt and options; NEVER contains keys
            $table->string('slot_label', 20)->nullable();
            $table->timestamps();

            $table->unique(['question_group_id', 'position']);
        });

        Schema::create('question_answers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('question_id')->constrained('questions')->cascadeOnDelete();
            $table->string('value', 500); // accepted answer in authoring form
            $table->string('normalized', 500); // precomputed per the scoring normalization rules
            $table->unsignedSmallInteger('position')->default(1);
            $table->boolean('is_primary')->default(false);
            $table->json('meta')->nullable(); // word limit, allowed variants
            $table->timestamps();

            $table->index(['question_id', 'position']);
        });

        Schema::create('question_explanations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('question_id')->unique()->constrained('questions')->cascadeOnDelete();
            $table->json('body'); // {en, vi}
            $table->timestamps();
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
