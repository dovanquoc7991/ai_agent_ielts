<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ContentStatus;
use App\Enums\Module;
use App\Enums\QuestionType;
use App\Enums\Skill;
use Illuminate\Validation\Rule;

/**
 * Create and update (full replacement) of a question group with its questions, keys and explanations. The shape of
 * `payload` per question type is checked by QuestionPayloadValidator in the service, not here.
 */
class QuestionGroupRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title', 'source']);
    }

    public function rules(): array
    {
        return [
            'skill' => ['required', Rule::enum(Skill::class)],
            'module' => ['required', Rule::enum(Module::class)],
            'question_type' => ['required', Rule::enum(QuestionType::class)],
            'passage_id' => ['sometimes', 'nullable', 'string', 'size:26'],
            'title' => ['required', 'string', 'min:1', 'max:190'],
            'instruction' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'payload' => ['present', 'array'],
            'status' => ['sometimes', Rule::in([ContentStatus::DRAFT->value, ContentStatus::READY->value])],
            'source' => ['sometimes', 'nullable', 'string', 'max:190'],
            'confirm_original' => ['sometimes', 'boolean'],
            'questions' => ['sometimes', 'array', 'max:60'],
            'questions.*' => ['array'],
            'questions.*.payload' => ['present', 'array'],
            'questions.*.marks' => ['sometimes', 'integer', 'min:1', 'max:10'],
            'questions.*.slot_label' => ['sometimes', 'nullable', 'string', 'max:20'],
            'questions.*.answers' => ['sometimes', 'nullable', 'array', 'max:12'],
            'questions.*.answers.*' => ['array'],
            'questions.*.answers.*.value' => ['required', 'string', 'max:500'],
            'questions.*.answers.*.is_primary' => ['sometimes', 'boolean'],
            'questions.*.explanation' => ['sometimes', 'nullable', 'array'],
            'questions.*.explanation.en' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'questions.*.explanation.vi' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ];
    }
}
