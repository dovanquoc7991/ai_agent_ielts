<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\Module;
use Illuminate\Validation\Rule;

/** Body of POST /admin/exam-sets/compose: a full Reading (parts 1-3) or Listening (parts 1-4) test built from existing parts. */
class ExamComposeRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title']);
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'min:3', 'max:190'],
            'skill' => ['required', Rule::in(['READING', 'LISTENING'])],
            'module' => ['sometimes', 'nullable', Rule::enum(Module::class)],
            'parts' => ['required', 'array', 'min:1', 'max:4'],
            'parts.*' => ['array'],
            'parts.*.part_number' => ['required', 'integer', 'min:1', 'max:4'],
            'parts.*.exam_set_id' => ['required', 'string', 'size:26'],
            'audio' => ['sometimes', 'nullable', 'array'],
            'audio.mode' => ['required_with:audio', Rule::in(['PARTS', 'FULL'])],
            'audio.asset_id' => ['required_if:audio.mode,FULL', 'nullable', 'string', 'size:26'],
        ];
    }
}
