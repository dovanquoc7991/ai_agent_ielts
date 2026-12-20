<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\Skill;
use Illuminate\Validation\Rule;

/** Create (POST) and update (PUT/PATCH) of an exam set. */
class ExamSetRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title']);
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'min:3', 'max:190'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('exam_sets', 'slug')->ignore($this->route('publicId'), 'public_id')],
            'kind' => [$req, Rule::enum(ExamMode::class)],
            'skill' => ['sometimes', 'nullable', Rule::enum(Skill::class)],
            'module' => [$req, Rule::enum(Module::class)],
            'sale_only' => ['sometimes', 'boolean'],
        ];
    }
}
