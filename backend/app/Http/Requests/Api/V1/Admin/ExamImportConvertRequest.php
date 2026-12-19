<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\Module;
use Illuminate\Validation\Rule;

/**
 * Body of POST /admin/exam-imports/convert. Only the container and the caps are checked here: the reference parts are
 * read tolerantly by ExamImportService (unknown fields are ignored) and reported as issues, never as 422.
 */
class ExamImportConvertRequest extends AdminRequest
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
            'parts' => ['required', 'array', 'min:1', 'max:'.$c['max_parts']],
            'parts.*' => ['array'],
            'parts.*.groups' => ['sometimes', 'nullable', 'array', 'max:'.$c['max_groups']],
            'parts.*.groups.*' => ['array'],
            'parts.*.groups.*.questions' => ['sometimes', 'nullable', 'array', 'max:'.$c['max_questions']],
            'type_overrides' => ['sometimes', 'nullable', 'array', 'max:240'],
            'type_overrides.*' => ['string', 'max:60'],
            'client_warnings' => ['sometimes', 'nullable', 'array', 'max:50'],
            'client_warnings.*' => ['array'],
            'client_warnings.*.code' => ['required', 'string', 'regex:/^[a-z0-9_]{1,60}$/'],
            'client_warnings.*.path' => ['sometimes', 'nullable', 'string', 'max:120'],
            'client_warnings.*.message' => ['sometimes', 'nullable', 'string', 'max:300'],
        ];
    }
}
