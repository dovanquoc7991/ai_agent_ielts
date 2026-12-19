<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\Module;
use App\Enums\QuestionType;
use Illuminate\Validation\Rule;

/** Body of POST /admin/exam-imports: reviewed parts in native (QuestionGroupRequest) shape plus the target. */
class ExamImportRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $max = (int) config('exam.import.max_kb') * 1024;
        if (strlen($this->getContent()) > $max) {
            abort(413, 'The import payload is too large.');
        }
    }

    public function rules(): array
    {
        $c = config('exam.import');

        return [
            'skill' => ['required', Rule::in(['READING', 'LISTENING'])],
            'module' => ['sometimes', Rule::enum(Module::class)],
            'confirm_original' => ['required', 'accepted'],
            'dry_run' => ['sometimes', 'boolean'],
            'allow_duplicate' => ['sometimes', 'boolean'],
            'mark_ready' => ['sometimes', 'boolean'],
            'target' => ['sometimes', 'nullable', 'array'],
            'target.mode' => ['sometimes', Rule::in(['bank', 'new_set', 'existing_version'])],
            'target.title' => ['sometimes', 'nullable', 'string', 'min:3', 'max:190'],
            'target.set_id' => ['required_if:target.mode,existing_version', 'nullable', 'string', 'size:26'],
            'target.version' => ['required_if:target.mode,existing_version', 'nullable', 'integer', 'min:1'],
            'parts' => ['required', 'array', 'min:1', 'max:'.$c['max_parts']],
            'parts.*' => ['array'],
            'parts.*.part_number' => ['required', 'integer', 'min:1', 'max:4'],
            'parts.*.passage' => ['required', 'array'],
            'parts.*.passage.title' => ['required', 'string', 'min:1', 'max:190'],
            'parts.*.passage.body' => ['sometimes', 'nullable', 'string', 'max:200000'],
            'parts.*.passage.transcript' => ['sometimes', 'nullable', 'string', 'max:200000'],
            'parts.*.passage.explanation_html' => ['sometimes', 'nullable', 'string', 'max:200000'],
            'parts.*.passage.audio_asset_id' => ['sometimes', 'nullable', 'string', 'size:26'],
            'parts.*.groups' => ['required', 'array', 'min:1', 'max:'.$c['max_groups']],
            'parts.*.groups.*' => ['array'],
            'parts.*.groups.*.question_type' => ['required', Rule::enum(QuestionType::class)],
            'parts.*.groups.*.title' => ['required', 'string', 'min:1', 'max:190'],
            'parts.*.groups.*.instruction' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'parts.*.groups.*.payload' => ['present', 'array'],
            'parts.*.groups.*.questions' => ['required', 'array', 'min:1', 'max:'.$c['max_questions']],
            'parts.*.groups.*.questions.*' => ['array'],
            'parts.*.groups.*.questions.*.payload' => ['present', 'array'],
            'parts.*.groups.*.questions.*.explanation' => ['sometimes', 'nullable', 'array'],
            'parts.*.groups.*.questions.*.explanation.en' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'parts.*.groups.*.questions.*.explanation.vi' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'parts.*.groups.*.questions.*.answers' => ['sometimes', 'nullable', 'array', 'max:12'],
            'parts.*.groups.*.questions.*.answers.*' => ['array'],
            'parts.*.groups.*.questions.*.answers.*.value' => ['required', 'string', 'max:500'],
            'parts.*.groups.*.questions.*.answers.*.is_primary' => ['sometimes', 'boolean'],
        ];
    }
}
