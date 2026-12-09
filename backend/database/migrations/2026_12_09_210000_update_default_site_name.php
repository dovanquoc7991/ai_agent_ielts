<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $this->renameDefault('IELTS Mock Test Platform', 'The Test Room Platform');
    }

    public function down(): void
    {
        $this->renameDefault('The Test Room Platform', 'IELTS Mock Test Platform');
    }

    private function renameDefault(string $from, string $to): void
    {
        DB::transaction(function () use ($from, $to) {
            $setting = DB::table('website_settings')->where('key', 'site_name')->lockForUpdate()->first(['id', 'value']);

            if ($setting === null || json_decode((string) $setting->value, true) !== $from) {
                return;
            }

            DB::table('website_settings')->where('id', $setting->id)->update([
                'value' => json_encode($to, JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);
            DB::afterCommit(fn () => Cache::forget('website_settings.public'));
        });
    }
};
