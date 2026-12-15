<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 10 (Phase 2): Writing practice and AI/examiner evaluation.
 * Design: SCORING_AND_ANALYTICS.md sections 4-7 (evaluations are scoring_records rows; no evaluation_tasks table).
 *
 * - attempt_answers.word_count: server-computed word count of a written answer (null for non-writing rows).
 * - scoring_records: which answer was evaluated, criterion bands, feedback text and language, rubric/provider/model
 *   versions, the examiner and claim time, and the AI job state (evaluation_status, evaluation_attempts, error_code).
 *   Estimated vs verified stays in the existing `status` (ESTIMATED/VERIFIED). Essay text is never stored here
 *   (it lives in attempt_answers.answer); error_code is a machine code only.
 * Additive and nullable, so existing rows are untouched.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('attempt_answers', function (Blueprint $table) {
            $table->unsignedInteger('word_count')->nullable()->after('answer');
        });

        Schema::table('scoring_records', function (Blueprint $table) {
            $table->foreignId('attempt_answer_id')->nullable()->after('exam_attempt_id')
                ->constrained('attempt_answers')->restrictOnDelete(); // the written answer this record evaluates
            $table->json('criteria')->nullable()->after('band'); // {"task_response": 6.5, ...}, half-band steps
            $table->text('feedback')->nullable()->after('criteria');
            $table->string('feedback_language', 8)->nullable()->after('feedback'); // en, vi
            $table->string('rubric_version', 32)->nullable()->after('feedback_language');
            $table->string('provider', 32)->nullable()->after('rubric_version'); // AI source only
            $table->string('model', 64)->nullable()->after('provider'); // AI source only
            $table->foreignId('evaluator_id')->nullable()->after('model')
                ->constrained('users')->restrictOnDelete(); // ADMIN who evaluates (EXAMINER source)
            $table->timestamp('claimed_at')->nullable()->after('evaluator_id'); // examiner queue claim
            $table->string('evaluation_status', 16)->nullable()->after('claimed_at'); // AI job: PENDING, PROCESSING, COMPLETED, FAILED
            $table->unsignedTinyInteger('evaluation_attempts')->default(0)->after('evaluation_status');
            $table->string('error_code', 64)->nullable()->after('evaluation_attempts');

            $table->index(['status', 'skill']); // examiner queue: PENDING records per skill
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
