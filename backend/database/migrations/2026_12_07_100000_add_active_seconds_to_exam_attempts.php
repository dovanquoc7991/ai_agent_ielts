<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Active study time (DRAFT, ADR-018 follow-up). `active_seconds` accumulates only gaps between activity signals
 * (heartbeat, save, resume, submit) shorter than `exam.attempt.heartbeat_gap_seconds`. Legacy rows keep
 * `active_seconds_tracked = false` and keep the old wall-clock estimate in the progress summary.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exam_attempts', function (Blueprint $table) {
            $table->unsignedInteger('active_seconds')->default(0)->after('last_activity_at');
            $table->boolean('active_seconds_tracked')->default(false)->after('active_seconds');
        });
    }

    public function down(): void {}
};
