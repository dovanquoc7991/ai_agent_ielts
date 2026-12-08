<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Optional nickname (user decision 2026-12-08): the name the learner wants to be called, separate from the full name.
 * Null = not set (clients fall back to `name`). No backfill, no index (read only with the owner's row).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('nickname', 60)->nullable()->after('name');
        });
    }

    public function down(): void {}
};
