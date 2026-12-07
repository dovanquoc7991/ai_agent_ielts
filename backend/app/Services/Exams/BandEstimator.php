<?php

namespace App\Services\Exams;

use App\Enums\Module;
use App\Enums\Skill;
use App\Models\BandConversion;

/**
 * Practice band estimate for Listening and Reading (ADR-018, proposed): the raw score is scaled to a mark out of 40
 * and looked up in `band_conversions` (the row with the largest raw_min <= scaled). Indicative values only, never an
 * official IELTS score. The band is stored on the scoring record at finalize, so later table edits do not rewrite history.
 */
class BandEstimator
{
    public function estimate(Skill $skill, ?Module $module, float $raw, float|int $rawMax): ?float
    {
        if (($skill !== Skill::LISTENING && $skill !== Skill::READING) || $rawMax <= 0) {
            return null;
        }
        $scaled = max(0, min(40, (int) round($raw / $rawMax * 40)));

        $query = BandConversion::query()->where('skill', $skill->value)->where('raw_min', '<=', $scaled);
        if ($skill === Skill::LISTENING) {
            $query->whereNull('module');
        } else {
            $query->where('module', $module === Module::GENERAL_TRAINING ? Module::GENERAL_TRAINING->value : Module::ACADEMIC->value);
        }
        $band = $query->orderByDesc('raw_min')->value('band');

        return $band === null ? null : (float) $band;
    }
}
