<?php

use Carbon\CarbonImmutable;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/* HRT-07 (DRAFT): hearts spent before regeneration shipped have no anchor, so they would never regenerate that day.
   Start their timer at deploy time, for today's rows only (earlier days are already closed). */
return new class extends Migration
{
    public function up(): void
    {
        $today = CarbonImmutable::now((string) config('vocabulary.hearts.timezone', 'Asia/Ho_Chi_Minh'))->toDateString();
        $now = CarbonImmutable::now((string) config('app.timezone', 'UTC'))->format('Y-m-d H:i:s');

        DB::table('daily_heart_usages')
            ->where('usage_date', $today)
            ->whereNull('regen_anchor_at')
            ->whereColumn('used_count', '>', DB::raw('restored_count + regen_count'))
            ->update(['regen_anchor_at' => $now]);
    }

    public function down(): void {}
};
