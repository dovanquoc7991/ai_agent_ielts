<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Sprint 8 (Phase 2): server-side "play once" state for Listening audio.
 * Acceptance criterion 1a/4: in Part Test the audio plays once with no replay; the server must be able to
 * refuse a second audio grant for the same attempt and asset. The unique key makes "first play wins" atomic
 * across tabs without locking the attempt row. created_at is the time of the first granted play.
 * This replaces a generic attempt_events log, which no document requires for Sprint 8.
 * Forward-only; kept in its own migration so it stays independent of the core attempt tables.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attempt_media_plays', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_attempt_id')->constrained('exam_attempts')->restrictOnDelete();
            $table->foreignId('media_asset_id')->constrained('media_assets')->restrictOnDelete();
            $table->timestamps();

            $table->unique(['exam_attempt_id', 'media_asset_id']);
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
