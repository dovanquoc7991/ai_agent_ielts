<?php

namespace App\Services\Exams;

use App\Enums\QuestionType;
use App\Http\Resources\Api\V1\Exam\StudentMediaResource;
use App\Http\Resources\Api\V1\Exam\StudentPassageResource;
use App\Http\Resources\Api\V1\Exam\StudentQuestionGroupResource;
use App\Models\AttemptAnswer;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionGroup;
use App\Services\Speaking\SpeakingConfig;
use Illuminate\Http\Request;

/**
 * Student-safe content of an attempt's exam version (frozen content, so it is read live, never copied). Built from
 * the Sprint 7 student serializers like the admin preview. Accepted answers, explanations and transcripts are loaded
 * and added ONLY when `$review` is given, which the result endpoint does after the attempt has ended and only as far
 * as the attempt's feedback configuration allows.
 */
class AttemptContentService
{
    /** @param bool $withKeys load accepted answers and explanations (review only) */
    public function load(ExamVersion $version, bool $withKeys = false): ExamVersion
    {
        return $version->load([
            'set',
            'sections.parts.passage.audioAsset',
            'sections.parts.items.group' => fn ($q) => $q->with([
                'passage.audioAsset',
                'questions' => fn ($questions) => $withKeys ? $questions->with(['answers', 'explanation']) : $questions,
            ]),
        ]);
    }

    /**
     * @param  array{answers: array<int, AttemptAnswer>, explanations: bool}|null  $review  answers keyed by question id
     * @return array{sections: list<array<string, mixed>>}
     */
    public function compose(ExamVersion $version, Request $request, ?array $review = null): array
    {
        $this->load($version, $review !== null && $review['explanations']);

        return ['sections' => $version->sections->map(fn ($section) => [
            'title' => $section->title,
            'skill' => $section->skill->value,
            'position' => $section->position,
            'audio' => $this->fullAudio($section->config, $request), // full-test audio, or null: then each part plays its own passage audio in order
            'parts' => $section->parts->map(fn ($part) => [
                'label' => $part->label,
                'position' => $part->position,
                'instruction' => $part->instruction,
                'passage' => $part->passage ? $this->passage($part->passage, $request, $review) : null,
                'items' => $part->items->map(fn ($item) => [
                    'position' => $item->position,
                    'number_start' => $item->number_start,
                    'number_end' => $item->number_end,
                    'group' => $this->group($item->group, $item->number_start, $request, $review),
                ])->values()->all(),
            ])->values()->all(),
        ])->values()->all()];
    }

    private function fullAudio(?array $sectionConfig, Request $request): ?array
    {
        $id = ExamConfig::fullAudioId($sectionConfig);
        $asset = $id ? MediaAsset::query()->where('public_id', $id)->first() : null;

        return $asset ? (new StudentMediaResource($asset))->resolve($request) : null;
    }

    private function passage(Passage $passage, Request $request, ?array $review): array
    {
        $out = (new StudentPassageResource($passage))->resolve($request);
        if ($review !== null && $review['explanations']) {
            $out['transcript'] = $passage->transcript;
            $out['explanation_html'] = $passage->explanation_html; // review only: after submit, explanations enabled
        }

        return $out;
    }

    private function group(QuestionGroup $group, ?int $numberStart, Request $request, ?array $review): array
    {
        $out = (new StudentQuestionGroupResource($group))->resolve($request);
        $out['questions'] = $group->questions->values()->map(function (Question $q, int $i) use ($group, $out, $numberStart, $review) {
            $question = $out['questions'][$i] + ['number' => $numberStart !== null ? $numberStart + $i : null];
            if ($group->question_type->family() === QuestionType::FAMILY_SPEAKING) {
                $question['timing'] = SpeakingConfig::timing($q, $group->question_type); // part, prep/response seconds, server duration cap
            }
            if ($review === null) {
                return $question;
            }
            $answer = $review['answers'][$q->id] ?? null;
            $result = [
                'answer' => $answer?->text(),
                'is_correct' => (bool) $answer?->is_correct,
                'marks_awarded' => $answer?->marks_awarded !== null ? (float) $answer->marks_awarded : 0.0,
            ];
            if ($review['explanations']) {
                $result['correct_answers'] = $q->answers->sortByDesc('is_primary')->pluck('value')->values()->all();
                $result['explanation'] = $q->explanation?->body;
            }

            return $question + ['result' => $result];
        })->all();

        return $out;
    }
}
