<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Product decision 2026-12-08: the exam kinds are FULL_MOCK, SKILL_TEST and PART_TEST; the PRACTICE value becomes
 * SKILL_TEST (data only, no schema change: the 16-character columns fit it). Every stored mode value is rewritten:
 * exam_sets.kind, exam_attempts.mode, the exam_versions.allowed_modes list and the exam_versions.config keys.
 * exam_sections.config and exam_attempts.config_snapshot are not keyed by mode and stay as they are (an existing
 * attempt keeps the rules it started with). Audit log rows are history and are not rewritten.
 * On up(), the timer, audio and feedback overrides of a renamed PRACTICE block are dropped (they described practice
 * behaviour); down() renames the key back but cannot restore those dropped overrides.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->rename('PRACTICE', 'SKILL_TEST');
    }

    public function down(): void
    {
        $this->rename('SKILL_TEST', 'PRACTICE');
    }

    private function rename(string $from, string $to): void
    {
        DB::transaction(function () use ($from, $to) {
            DB::table('exam_sets')->where('kind', $from)->update(['kind' => $to]);
            DB::table('exam_attempts')->where('mode', $from)->update(['mode' => $to]);

            // JSON documents are rewritten in PHP (list values and object keys), only on rows that mention the mode.
            DB::table('exam_versions')
                ->where(fn ($q) => $q->whereJsonContains('allowed_modes', $from)->orWhereRaw('JSON_CONTAINS_PATH(config, \'one\', ?)', ['$.'.$from]))
                ->select(['id', 'allowed_modes', 'config'])
                ->chunkById(200, function ($rows) use ($from, $to) {
                    foreach ($rows as $row) {
                        $modes = json_decode((string) $row->allowed_modes, true);
                        $modes = is_array($modes) ? array_map(fn ($m) => $m === $from ? $to : $m, $modes) : $modes;

                        $config = $row->config === null ? null : json_decode((string) $row->config, true);
                        if (is_array($config) && array_key_exists($from, $config)) {
                            $renamed = [];
                            foreach ($config as $key => $value) {
                                if ($key === $from && $to === 'SKILL_TEST' && is_array($value)) {
                                    // Practice-era overrides (untimed, replayable audio, immediate feedback) must not
                                    // turn a skill test back into practice: drop them so the SKILL_TEST defaults apply.
                                    unset($value['timer'], $value['audio'], $value['feedback']);
                                }
                                $renamed[$key === $from ? $to : $key] = $value;
                            }
                            $config = $renamed;
                        }

                        DB::table('exam_versions')->where('id', $row->id)->update([
                            'allowed_modes' => json_encode($modes, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                            'config' => $config === null ? null : json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                        ]);
                    }
                });
        });
    }
};
