<?php

namespace Database\Factories;

use App\Enums\XpEventType;
use App\Models\User;
use App\Models\XpLedgerEntry;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<XpLedgerEntry> */
class XpLedgerEntryFactory extends Factory
{
    protected $model = XpLedgerEntry::class;

    public function definition(): array
    {
        $ref = (string) Str::ulid();

        return [
            'user_id' => User::factory(),
            'event_type' => XpEventType::GAME_ROUND,
            'source_ref' => $ref,
            'delta' => 10,
            'dedupe_key' => 'game:'.$ref,
            'day_key' => now()->toDateString(),
        ];
    }
}
