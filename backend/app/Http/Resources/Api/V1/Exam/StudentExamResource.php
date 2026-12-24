<?php

namespace App\Http\Resources\Api\V1\Exam;

use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Services\Exams\ExamAdminService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Arr;

/**
 * Student catalog entry: an explicit allowlist, no content (no passage, audio, question or key). The catalog values
 * computed by AttemptStartService (question count, access, active attempt, and for the detail the config, time limit
 * and outline) arrive on the model as the `catalog` attribute.
 *
 * @mixin ExamSet
 */
class StudentExamResource extends JsonResource
{
    /** Config groups a student client may see. Plan quota is exposed as `access` instead. */
    private const CONFIG_GROUPS = ['timer', 'navigation', 'feedback', 'audio', 'review', 'retry', 'autosave'];

    public bool $detailed = false;

    public function detailed(): static
    {
        $this->detailed = true;

        return $this;
    }

    public static function publicConfig(array $config): array
    {
        return Arr::only($config, self::CONFIG_GROUPS);
    }

    /** `exam` block shared by attempt payloads. */
    public static function summary(ExamSet $set, ExamVersion $version): array
    {
        return [
            'id' => $set->public_id,
            'slug' => $set->slug,
            'title' => $set->title,
            'kind' => $set->kind->value,
            'skill' => $set->skill?->value,
            'module' => $set->module->value,
            'version' => $version->version,
        ];
    }

    public function toArray(Request $request): array
    {
        $set = $this->resource;
        $catalog = (array) $set->getAttribute('catalog');
        $out = self::summary($set, $set->currentVersion) + [
            'question_count' => $catalog['question_count'] ?? 0,
            'parts' => $catalog['parts'] ?? [],
            'question_types' => $catalog['question_types'] ?? [],
            'access' => $catalog['access'] ?? null,
            'sale_only' => $catalog['sale_only'] ?? false,
            'owned_via_bundle' => $catalog['owned_via_bundle'] ?? false,
            'bundle_required' => $catalog['bundle_required'] ?? null,
            'schedule' => $set->schedulePayload(),
            'active_attempt_id' => $catalog['active_attempt_id'] ?? null,
            'time_limit_seconds' => $catalog['time_limit_seconds'] ?? null,
            'unfinished' => $catalog['unfinished'] ?? null,
            'last_result' => $catalog['last_result'] ?? null,
            'thumbnail_url' => ExamAdminService::thumbnailUrl($set->thumbnail_path),
            'first_published_at' => $set->first_published_at?->toIso8601String(),
            // "New" label (ADR-018): within `exam.new_badge_days` of the first publication, never reset by a republish.
            'is_new' => $set->first_published_at !== null
                && $set->first_published_at->greaterThanOrEqualTo(now()->subDays((int) config('exam.new_badge_days', 7))),
        ];
        if ($this->detailed) {
            $out += [
                'config' => self::publicConfig((array) ($catalog['config'] ?? [])),
                'sections' => $set->currentVersion->sections->map(fn ($s) => [
                    'title' => $s->title,
                    'skill' => $s->skill->value,
                    'position' => $s->position,
                    'parts' => $s->parts->map(fn ($p) => [
                        'label' => $p->label,
                        'position' => $p->position,
                        'instruction' => $p->instruction,
                        'question_count' => (int) $p->items->sum(fn ($i) => $i->number_start !== null ? $i->number_end - $i->number_start + 1 : 0),
                    ])->values()->all(),
                ])->values()->all(),
            ];
        }

        return $out;
    }
}
