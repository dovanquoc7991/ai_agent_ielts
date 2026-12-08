<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Last time an item's start/end time was set or changed (DRAFT). Readers use `schedule_changed_at ?? created_at`.
 * Additive and forward-only.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['events' => 'ends_at', 'exam_sets' => 'scheduled_end_at', 'course_sessions' => 'ends_at', 'study_sessions' => 'ends_at'] as $name => $after) {
            Schema::table($name, function (Blueprint $table) use ($after) {
                $table->timestamp('schedule_changed_at')->nullable()->after($after);
            });
        }

        // An exam set is created long before it is scheduled, so created_at would be a wrong fallback.
        DB::table('exam_sets')
            ->whereNotNull('scheduled_start_at')
            ->update(['schedule_changed_at' => DB::raw('updated_at')]);
    }

    public function down(): void {}
};
