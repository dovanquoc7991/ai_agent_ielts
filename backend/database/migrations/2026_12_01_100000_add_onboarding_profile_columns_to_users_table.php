<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Additive: onboarding profile on users. All columns are nullable; enum-like columns hold the
 * lowercase values of App\Enums\Gender, StudyPurpose and CurrentLevel (validated in the app, no DB ENUM).
 * date_of_birth and gender are personal data.
 *
 * Backfill: every existing account (soft-deleted ones included) is marked onboarded at its
 * created_at so the onboarding gate only applies to accounts created after this migration.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->date('date_of_birth')->nullable()->after('last_login_at');
            $table->string('gender', 24)->nullable()->after('date_of_birth');
            $table->string('avatar_emoji', 32)->nullable()->after('gender');
            $table->decimal('target_band', 2, 1)->nullable()->after('avatar_emoji');
            $table->date('exam_date')->nullable()->after('target_band');
            $table->string('study_purpose', 24)->nullable()->after('exam_date');
            $table->string('current_level', 24)->nullable()->after('study_purpose');
            $table->timestamp('onboarding_completed_at')->nullable()->after('current_level');
        });

        // created_at is nullable in the base table; fall back to the migration time so no existing
        // account is left gated.
        DB::table('users')
            ->whereNull('onboarding_completed_at')
            ->update(['onboarding_completed_at' => DB::raw('COALESCE(created_at, CURRENT_TIMESTAMP)')]);
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
