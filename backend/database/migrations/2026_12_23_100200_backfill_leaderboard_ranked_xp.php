<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/*
 * ADR-021 data migration: fills the ranked XP columns from `xp_ledger` and gives every `user_gamification` row a
 * `leaderboard_key`. It only writes the columns added by 2026_12_23_100000: no row is inserted or deleted and no other
 * column (including `updated_at`) changes. Values are recalculated, not added, and existing keys are kept, so running it
 * again is safe.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->backfillRankedXp();
        $this->backfillKeys();
    }

    public function down(): void {}

    private function backfillRankedXp(): void
    {
        DB::table('users')->select('id')->chunkById(200, function ($users) {
            $ids = $users->pluck('id')->all();

            DB::transaction(function () use ($ids) {
                // XP awards lock this row too, so none can land between reading the ledger and writing the sums.
                DB::table('user_gamification')->whereIn('user_id', $ids)->lockForUpdate()->pluck('user_id');

                $days = DB::table('xp_ledger')->whereIn('user_id', $ids)
                    ->groupBy('user_id', 'day_key')
                    ->select('user_id', 'day_key')
                    ->selectRaw('SUM(delta) AS xp')
                    ->selectRaw('MAX(created_at) AS last_at')
                    ->get();

                foreach ($days->groupBy('user_id') as $userId => $rows) {
                    $total = 0;
                    foreach ($rows as $row) {
                        $xp = (int) $row->xp;
                        $total += $xp;
                        DB::table('daily_activity')->where('user_id', $userId)->where('day_key', $row->day_key)
                            ->update(['ranked_xp' => $xp, 'ranked_at' => $row->last_at]);
                    }
                    DB::table('user_gamification')->where('user_id', $userId)
                        ->update(['ranked_xp_total' => $total, 'ranked_at' => $rows->max('last_at')]);
                }
            });
        });
    }

    private function backfillKeys(): void
    {
        DB::table('user_gamification')->whereNull('leaderboard_key')->select('user_id')->chunkById(500, function ($rows) {
            foreach ($rows as $row) {
                DB::table('user_gamification')->where('user_id', $row->user_id)->whereNull('leaderboard_key')
                    ->update(['leaderboard_key' => $this->randomKey()]);
            }
        }, 'user_id');
    }

    /* 26 random characters of the ULID alphabet, no timestamp part (the last 4 are the public "code"). */
    private function randomKey(): string
    {
        $alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
        $key = '';
        for ($i = 0; $i < 26; $i++) {
            $key .= $alphabet[random_int(0, 31)];
        }

        return $key;
    }
};
