<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 8 (Phase 2): execution side for Listening Practice and Part Test.
 * Design: docs/architecture/EXAM_ENGINE_ARCHITECTURE.md sections 4-9, QUESTION_BANK_DESIGN.md section 4,
 * SCORING_AND_ANALYTICS.md sections 5-6.
 *
 * Snapshot strategy: a published exam version and the frozen bank rows it references are immutable
 * (copy-on-write revisions), so the attempt stores the exam_version_id reference plus the resolved
 * config_snapshot. No content copy and no extra content hash (exam_versions.content_hash already carries it).
 *
 * Not created here on purpose: attempt_sections (Full Mock sequencing, later sprint), recording tables
 * (Sprint 11), band conversion tables (Sprint 13), examiner_feedback (Sprint 10+).
 * The attempt links to its entitlement charge through exam_attempts.entitlement_usage_id; the usage row
 * carries reference_type = 'exam_attempt' / reference_id = exam_attempts.id. Entitlement tables are untouched.
 * History is kept: every FK here restricts deletion.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exam_attempts', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('exam_version_id')->constrained('exam_versions')->restrictOnDelete();
            $table->string('mode', 16); // PRACTICE, PART_TEST, FULL_MOCK
            $table->string('status', 16)->default('IN_PROGRESS'); // IN_PROGRESS, SUBMITTED, EXPIRED, ABANDONED, VOIDED
            $table->string('result_status', 16)->default('PENDING'); // PENDING, PARTIAL, COMPLETE
            $table->json('config_snapshot'); // effective config resolved once at start (engine doc section 4)
            $table->string('start_key', 100); // client Idempotency-Key; unique per user
            $table->string('active_client_id', 36)->nullable(); // single-writer takeover (engine doc section 7)
            $table->foreignId('entitlement_id')->nullable()->constrained('user_entitlements')->restrictOnDelete();
            $table->foreignId('entitlement_usage_id')->nullable()->constrained('entitlement_usages')->restrictOnDelete();
            $table->timestamp('started_at');
            $table->timestamp('deadline_at')->nullable(); // null = advisory/no hard deadline
            $table->timestamp('submitted_at')->nullable(); // student submit (server time)
            $table->timestamp('expired_at')->nullable(); // when the server moved it to EXPIRED
            $table->timestamp('last_activity_at')->nullable();
            $table->json('last_position')->nullable(); // resume position, client-defined
            $table->timestamps();

            $table->unique(['user_id', 'start_key']); // idempotent start
            $table->index(['user_id', 'status', 'started_at']); // resume lookup and history
            $table->index(['status', 'deadline_at']); // attempts:expire sweep
        });

        Schema::create('attempt_answers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_attempt_id')->constrained('exam_attempts')->restrictOnDelete();
            $table->foreignId('question_id')->constrained('questions')->restrictOnDelete();
            $table->json('answer')->nullable(); // typed value, e.g. {"text": "..."}; null for a flag-only row
            $table->unsignedInteger('client_seq')->default(0); // per-question, client owned; upsert only if higher
            $table->boolean('is_flagged')->default(false);
            $table->timestamp('answered_at')->nullable(); // server receipt time of the answer
            $table->boolean('is_correct')->nullable(); // set at grading
            $table->decimal('marks_awarded', 4, 1)->nullable(); // set at grading
            $table->timestamps();

            $table->unique(['exam_attempt_id', 'question_id']); // upsert target; question_id index serves item analysis
        });

        Schema::create('scoring_records', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('exam_attempt_id')->constrained('exam_attempts')->restrictOnDelete();
            $table->string('skill', 16); // LISTENING, READING, WRITING, SPEAKING
            $table->string('scope', 16); // SECTION, SKILL, OVERALL
            $table->string('source', 16); // AUTO, AI, EXAMINER
            $table->string('status', 16); // PENDING, ESTIMATED, VERIFIED, SUPERSEDED
            // Append-only chain: a correction inserts a new row pointing at the one it replaces.
            $table->foreignId('supersedes_id')->nullable()->unique()->constrained('scoring_records')->restrictOnDelete();
            $table->decimal('raw_score', 4, 1)->nullable();
            $table->unsignedSmallInteger('raw_max')->nullable();
            $table->timestamp('evaluated_at')->nullable();
            $table->timestamps();

            $table->index(['exam_attempt_id', 'skill', 'status']); // latest non-superseded record per attempt/skill
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
