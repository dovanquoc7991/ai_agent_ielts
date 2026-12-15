<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 10 (Phase 2): examiner comments, AI-processing consent and AI usage counters.
 * Examiner actions are audited through the existing audit_logs table (no new audit table).
 * No Speaking tables here (Sprint 11 reuses these structures).
 */
return new class extends Migration
{
    public function up(): void
    {
        // Examiner (ADMIN in Phase 2) comment on an evaluation record; examiner-ready per SCORING_AND_ANALYTICS section 6.
        Schema::create('examiner_feedback', function (Blueprint $table) {
            $table->id();
            $table->foreignId('scoring_record_id')->constrained('scoring_records')->restrictOnDelete();
            $table->foreignId('examiner_id')->constrained('users')->restrictOnDelete();
            $table->text('comment');
            $table->json('annotations')->nullable(); // e.g. text ranges
            $table->timestamps();

            $table->index('scoring_record_id');
        });

        // Consent to AI processing; one row per user and disclosure version (history kept, latest version wins).
        Schema::create('ai_consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('version', 16);
            $table->timestamp('consented_at');
            $table->timestamps();

            $table->unique(['user_id', 'version']);
        });

        // AI evaluation requests per user and calendar month (period = YYYY-MM, UTC). Serves the per-user limit and,
        // summed over a period, the monthly cost cap. Short-window rate limiting uses the cache, not this table.
        Schema::create('ai_usage_counters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('period', 7);
            $table->unsignedInteger('request_count')->default(0);
            $table->timestamps();

            $table->unique(['user_id', 'period']); // atomic upsert target
            $table->index('period'); // monthly total across users
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
