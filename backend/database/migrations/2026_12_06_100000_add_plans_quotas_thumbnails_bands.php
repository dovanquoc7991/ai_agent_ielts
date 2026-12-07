<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Phase A of subscription plans + monthly exam quotas + exam thumbnails + bands (DRAFT, ADR-018 proposed).
 *
 * - packages.tier / user_entitlements.tier: PLUS | PREMIUM (App\Enums\PlanTier). FREE is implicit and never stored.
 *   The entitlement keeps a snapshot of the package tier at grant time.
 * - exam_sets.thumbnail_path (public storage path), exam_sets.first_published_at (catalog "new" ordering),
 *   backfilled from the earliest exam_versions.published_at.
 * - exam_attempts.counted_at: moment the attempt starts consuming the monthly quota (null = not counted).
 * - scoring_records.band and the band_conversions lookup (row with the largest raw_min <= raw).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('packages', function (Blueprint $table) {
            $table->string('tier', 16)->nullable()->after('type'); // PLUS, PREMIUM; null = no plan tier
        });

        Schema::table('user_entitlements', function (Blueprint $table) {
            $table->string('tier', 16)->nullable()->after('kind'); // snapshot of packages.tier at grant
        });

        Schema::table('exam_sets', function (Blueprint $table) {
            $table->string('thumbnail_path', 255)->nullable()->after('title');
            $table->timestamp('first_published_at')->nullable()->after('status');
            $table->index(['status', 'first_published_at']); // published catalog ordered by first publication
        });

        // Backfill: earliest non-null publication of any version of the set.
        DB::statement(
            'UPDATE exam_sets SET first_published_at = ('
            .'SELECT MIN(v.published_at) FROM exam_versions v WHERE v.exam_set_id = exam_sets.id'
            .') WHERE first_published_at IS NULL AND EXISTS ('
            .'SELECT 1 FROM exam_versions v2 WHERE v2.exam_set_id = exam_sets.id AND v2.published_at IS NOT NULL)'
        );

        Schema::table('exam_attempts', function (Blueprint $table) {
            $table->timestamp('counted_at')->nullable()->after('started_at'); // quota consumption moment
            $table->index(['user_id', 'mode', 'counted_at']); // monthly quota count per mode
            $table->index(['user_id', 'started_at']); // per-user attempts in a period regardless of status
        });

        Schema::table('scoring_records', function (Blueprint $table) {
            $table->decimal('band', 2, 1)->nullable()->after('raw_max');
        });

        Schema::create('band_conversions', function (Blueprint $table) {
            $table->id();
            $table->string('skill', 16); // LISTENING, READING
            $table->string('module', 24)->nullable(); // ACADEMIC, GENERAL_TRAINING; null = any module
            $table->unsignedTinyInteger('raw_min'); // 0..40 raw out of 40
            $table->decimal('band', 2, 1);
            $table->timestamps();

            $table->unique(['skill', 'module', 'raw_min']); // also serves the lookup
        });
    }

    public function down(): void
    {
        // Forward-only project: no rollback path.
    }
};
