<?php

namespace App\Services\Exams;

use App\Enums\ExamMode;
use App\Http\Resources\Api\V1\Exam\StudentMediaResource;
use App\Http\Resources\Api\V1\Exam\StudentPassageResource;
use App\Http\Resources\Api\V1\Exam\StudentQuestionGroupResource;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Admin preview (EX-04): composes the exam exactly as a student would receive it for one mode, from the student-safe
 * resources. It only READS: no attempt, no entitlement check or usage (EntitlementService is deliberately not a
 * dependency), no attempt or usage row. `$withKeys` adds answer keys, explanations and transcripts for the admin only
 * and is audited (ids only).
 */
class ExamPreviewService
{
    public function __construct(private readonly ExamAdminService $exams) {}

    /** @return array<string, mixed> */
    public function compose(ExamVersion $version, ?ExamMode $mode, bool $withKeys, Request $request): array
    {
        $this->exams->loadComposition($version);
        $version->sections->each(fn ($s) => $s->parts->each(fn ($p) => $p->items->each(
            fn ($item) => $item->group->load($withKeys ? ['questions.answers', 'questions.explanation'] : ['questions']),
        )));

        $allowed = $version->allowed_modes ?? [];
        $mode ??= ExamMode::tryFrom((string) ($allowed[0] ?? ''));
        if ($mode === null || ! in_array($mode->value, $allowed, true)) {
            throw ValidationException::withMessages(['mode' => ['The mode is not allowed for this version. Allowed: '.($allowed === [] ? 'none' : implode(', ', $allowed)).'.']]);
        }

        $numbers = ExamNumbering::assign($version);
        $set = $version->set;

        $preview = [
            'is_preview' => true,
            'mode' => $mode->value,
            'exam' => [
                'id' => $set->public_id, 'title' => $set->title, 'kind' => $set->kind->value,
                'skill' => $set->skill?->value, 'module' => $set->module->value,
                'version' => $version->version, 'version_status' => $version->status->value,
                'allowed_modes' => $allowed,
            ],
            'config' => ExamConfig::resolve($mode, $version->config),
            'sections' => $version->sections->map(fn ($section) => [
                'skill' => $section->skill->value,
                'title' => $section->title,
                'position' => $section->position,
                'config' => ExamConfig::resolve($mode, $version->config, $section->config, $section->skill),
                'audio' => ($full = ExamConfig::fullAudioId($section->config)) && ($asset = MediaAsset::query()->where('public_id', $full)->first())
                    ? (new StudentMediaResource($asset))->resolve($request) + ['admin_file_url' => '/api/v1/admin/media/'.$asset->public_id.'/file'] : null,
                'parts' => $section->parts->map(fn ($part) => [
                    'label' => $part->label,
                    'position' => $part->position,
                    'instruction' => $part->instruction,
                    'passage' => $part->passage ? $this->passage($part->passage, $withKeys, $request) : null,
                    'items' => $part->items->map(fn ($item) => [
                        'position' => $item->position,
                        // Published versions carry their frozen numbers; drafts get the numbers they would receive.
                        'number_start' => $item->number_start ?? ($numbers[$item->id][0] ?? null),
                        'number_end' => $item->number_end ?? ($numbers[$item->id][1] ?? null),
                        'group' => $this->group($item->group, $withKeys, $request),
                    ])->values()->all(),
                ])->values()->all(),
            ])->values()->all(),
        ];

        if ($withKeys) {
            // Answer keys, explanations and transcripts were exposed to this admin: one row, ids only, no content.
            AuditLogger::recordFor('exam_version.previewed_with_keys', $version, $request->user(), [
                'exam_set' => $set->public_id, 'version' => $version->version, 'mode' => $mode->value,
            ], request: $request);
        }

        return $preview;
    }

    private function passage(Passage $passage, bool $withKeys, Request $request): array
    {
        $out = (new StudentPassageResource($passage))->resolve($request);
        if ($passage->audioAsset) {
            $out['audio'] = (new StudentMediaResource($passage->audioAsset))->resolve($request)
                + ['admin_file_url' => '/api/v1/admin/media/'.$passage->audioAsset->public_id.'/file'];
        }
        if ($withKeys) {
            $out['transcript'] = $passage->transcript;
        }

        return $out;
    }

    private function group($group, bool $withKeys, Request $request): array
    {
        $out = (new StudentQuestionGroupResource($group))->resolve($request);
        if ($withKeys) {
            $out['questions'] = $group->questions->map(fn (Question $q, int $i) => $out['questions'][$i] + ['key' => [
                'answers' => $q->answers->map(fn ($a) => ['value' => $a->value, 'is_primary' => $a->is_primary])->values()->all(),
                'explanation' => $q->explanation?->body,
            ]])->values()->all();
        }

        return $out;
    }
}
