<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Learner study goals (DRAFT). Minutes per day / week / month; null = never set (clients show 60 / 480 / 1800).
 * Ranges and the daily <= weekly <= monthly rule are validated in the application.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedSmallInteger('daily_study_minutes')->nullable()->after('current_level');
            $table->unsignedSmallInteger('weekly_study_minutes')->nullable()->after('daily_study_minutes');
            $table->unsignedSmallInteger('monthly_study_minutes')->nullable()->after('weekly_study_minutes');
        });
    }

    public function down(): void {}
};
