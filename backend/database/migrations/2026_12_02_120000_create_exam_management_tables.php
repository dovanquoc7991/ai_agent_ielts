<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 7 (Phase 2): exam composition, content side only (no attempt tables).
 * Design: docs/architecture/QUESTION_BANK_DESIGN.md and EXAM_ENGINE_ARCHITECTURE.md section 4.
 * Per-mode configuration lives in exam_versions.config (validated at app level); a published version is
 * immutable (service-enforced). Sections/parts/items cascade only from their parent draft version.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exam_sets', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->string('slug', 160)->unique();
            $table->string('title', 190);
            $table->string('kind', 16); // FULL_MOCK, PART_TEST, PRACTICE
            $table->string('skill', 16)->nullable(); // null for Full Mock
            $table->string('module', 24); // ACADEMIC, GENERAL_TRAINING, BOTH
            $table->string('status', 16)->default('DRAFT'); // DRAFT, PUBLISHED, ARCHIVED
            // FK to exam_versions is added below (circular: exam_versions.exam_set_id references this table).
            $table->unsignedBigInteger('current_version_id')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['status', 'kind', 'skill', 'module']);
        });

        Schema::create('exam_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_set_id')->constrained('exam_sets')->restrictOnDelete();
            $table->unsignedSmallInteger('version');
            $table->string('status', 16)->default('DRAFT'); // DRAFT, PUBLISHED, ARCHIVED
            $table->json('config')->nullable(); // per-mode overrides; null = code defaults
            $table->json('allowed_modes'); // list of PRACTICE, PART_TEST, FULL_MOCK
            $table->timestamp('published_at')->nullable();
            $table->foreignId('published_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->char('content_hash', 64)->nullable(); // ordered item ids + config, set at publish
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['exam_set_id', 'version']);
        });

        Schema::table('exam_sets', function (Blueprint $table) {
            $table->foreign('current_version_id')->references('id')->on('exam_versions')->restrictOnDelete();
        });

        Schema::create('exam_sections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_version_id')->constrained('exam_versions')->cascadeOnDelete();
            $table->string('skill', 16); // LISTENING, READING, WRITING, SPEAKING
            $table->unsignedSmallInteger('position');
            $table->string('title', 190);
            $table->json('config')->nullable(); // section-level overrides
            $table->timestamps();

            $table->unique(['exam_version_id', 'position']);
        });

        Schema::create('exam_parts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_section_id')->constrained('exam_sections')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('label', 100); // "Part 1", "Passage 2", "Task 1"
            $table->foreignId('passage_id')->nullable()->constrained('passages')->restrictOnDelete();
            $table->text('instruction')->nullable();
            $table->timestamps();

            $table->unique(['exam_section_id', 'position']);
        });

        Schema::create('exam_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_part_id')->constrained('exam_parts')->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->foreignId('question_group_id')->constrained('question_groups')->restrictOnDelete();
            // Computed at publish (QUESTION_BANK_DESIGN section 7); null while the version is a draft.
            $table->unsignedSmallInteger('number_start')->nullable();
            $table->unsignedSmallInteger('number_end')->nullable();
            $table->timestamps();

            $table->unique(['exam_part_id', 'position']);
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
