<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('study_time_last_seen_at')->nullable();
        });

        Schema::table('daily_activity', function (Blueprint $table) {
            $table->unsignedInteger('study_seconds')->default(0);
        });
    }

    public function down(): void {}
};
