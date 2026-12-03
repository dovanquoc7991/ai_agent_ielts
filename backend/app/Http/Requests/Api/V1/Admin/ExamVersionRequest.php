<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ExamMode;
use App\Enums\Skill;
use Illuminate\Validation\Rule;

/** Update of a DRAFT exam version: modes, configuration, notes and (replacing) composition. */
class ExamVersionRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'allowed_modes' => ['sometimes', 'array', 'min:1', 'max:3'],
            'allowed_modes.*' => ['distinct', Rule::enum(ExamMode::class)],
            'config' => ['sometimes', 'nullable', 'array'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'sections' => ['sometimes', 'array', 'max:8'],
            'sections.*' => ['array'],
            'sections.*.skill' => ['required', Rule::enum(Skill::class)],
            'sections.*.title' => ['required', 'string', 'min:1', 'max:190'],
            'sections.*.config' => ['sometimes', 'nullable', 'array'],
            'sections.*.parts' => ['sometimes', 'array', 'max:20'],
            'sections.*.parts.*' => ['array'],
            'sections.*.parts.*.label' => ['required', 'string', 'min:1', 'max:100'],
            'sections.*.parts.*.passage_id' => ['sometimes', 'nullable', 'string', 'size:26'],
            'sections.*.parts.*.instruction' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'sections.*.parts.*.items' => ['sometimes', 'array', 'max:40'],
            'sections.*.parts.*.items.*' => ['array'],
            'sections.*.parts.*.items.*.question_group_id' => ['required', 'string', 'size:26'],
        ];
    }
}
