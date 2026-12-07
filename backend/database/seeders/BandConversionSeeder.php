<?php

namespace Database\Seeders;

use App\Enums\Module;
use App\Enums\Skill;
use App\Models\BandConversion;
use Illuminate\Database\Seeder;

/**
 * Raw (out of 40) to band reference data. Indicative values, verify against official IELTS guidance.
 *
 * Lookup rule (implemented in the scoring service): the row with the largest raw_min <= raw. Each table has a
 * raw_min 0 floor. Idempotent: rows are matched on (skill, module, raw_min) and their band is updated. Matching
 * is done in PHP (updateOrCreate) instead of an upsert because MySQL unique keys do not treat NULL module values
 * as equal, so ON DUPLICATE KEY would insert duplicates for the module-agnostic Listening rows.
 */
class BandConversionSeeder extends Seeder
{
    public function run(): void
    {
        $tables = [
            [Skill::LISTENING, null, [
                39 => 9.0, 37 => 8.5, 35 => 8.0, 32 => 7.5, 30 => 7.0, 26 => 6.5, 23 => 6.0, 18 => 5.5,
                16 => 5.0, 13 => 4.5, 10 => 4.0, 8 => 3.5, 6 => 3.0, 4 => 2.5, 0 => 0.0,
            ]],
            [Skill::READING, Module::ACADEMIC, [
                39 => 9.0, 37 => 8.5, 35 => 8.0, 33 => 7.5, 30 => 7.0, 27 => 6.5, 23 => 6.0, 19 => 5.5,
                15 => 5.0, 13 => 4.5, 10 => 4.0, 8 => 3.5, 6 => 3.0, 4 => 2.5, 0 => 0.0,
            ]],
            [Skill::READING, Module::GENERAL_TRAINING, [
                40 => 9.0, 39 => 8.5, 37 => 8.0, 36 => 7.5, 34 => 7.0, 32 => 6.5, 30 => 6.0, 27 => 5.5,
                23 => 5.0, 19 => 4.5, 15 => 4.0, 12 => 3.5, 9 => 3.0, 6 => 2.5, 0 => 0.0,
            ]],
        ];

        foreach ($tables as [$skill, $module, $rows]) {
            foreach ($rows as $rawMin => $band) {
                BandConversion::updateOrCreate(
                    ['skill' => $skill->value, 'module' => $module?->value, 'raw_min' => $rawMin],
                    ['band' => $band],
                );
            }
        }
    }
}
