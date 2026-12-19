<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 11 (Phase 2): Speaking recordings. Design: SPEAKING_RECORDING_ARCHITECTURE.md sections 3, 4, 8, 9, 10;
 * docs/database/SCHEMA.md section 17. Metadata only: audio bytes live on the private `recordings` disk.
 * Additive and forward-only. Deleting an attempt or question with recordings is rejected (restrict); deleting a
 * recording removes its segment rows (cascade).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('speaking_recordings', function (Blueprint $table) {
            $table->id();
            $table->string('public_id', 26)->unique();
            $table->foreignId('exam_attempt_id')->constrained('exam_attempts')->restrictOnDelete();
            $table->foreignId('question_id')->constrained('questions')->restrictOnDelete();
            $table->string('client_recording_id', 36); // client-generated id: idempotent "create take"
            $table->unsignedSmallInteger('take_no')->default(1);
            $table->string('status', 16)->default('RECORDING');
            $table->string('mime_type', 100);
            $table->unsignedInteger('duration_ms')->nullable();
            $table->unsignedBigInteger('size_bytes')->nullable();
            $table->char('sha256', 64)->nullable();
            $table->unsignedSmallInteger('segment_count')->nullable();
            $table->string('disk', 32);
            $table->string('path', 255)->nullable(); // relative to disk; null before assembly and after deletion
            $table->string('failure_code', 40)->nullable(); // machine code only
            $table->timestamp('last_segment_at')->nullable();
            $table->timestamp('finalized_at')->nullable();
            $table->timestamp('locked_at')->nullable();
            $table->timestamp('retain_until')->nullable();
            $table->timestamp('deleted_at')->nullable(); // single purge/deletion timestamp (no SoftDeletes trait)
            $table->string('deleted_reason', 16)->nullable();
            $table->timestamps();

            $table->unique(['exam_attempt_id', 'question_id', 'client_recording_id'], 'speaking_recordings_client_take_unique');
            $table->unique(['exam_attempt_id', 'question_id', 'take_no'], 'speaking_recordings_take_no_unique');
            $table->index(['status', 'last_segment_at']); // stale-upload sweep, admin failure list
            $table->index('retain_until'); // recordings:purge
        });

        Schema::create('recording_segments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('speaking_recording_id')->constrained('speaking_recordings')->cascadeOnDelete();
            $table->unsignedSmallInteger('seq'); // 0-based
            $table->unsignedInteger('size_bytes');
            $table->char('sha256', 64)->nullable();
            $table->string('status', 16)->default('RECEIVED');
            $table->string('path', 255)->nullable();
            $table->timestamp('received_at')->useCurrent();
            $table->timestamps();

            $table->unique(['speaking_recording_id', 'seq']);
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
