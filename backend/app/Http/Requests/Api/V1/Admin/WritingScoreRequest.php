<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Writing\WritingRubric;

/** Examiner scoring: four criterion bands in half steps and an optional comment. */
class WritingScoreRequest extends AdminRequest
{
    public function rules(): array
    {
        $rules = ['criteria' => ['required', 'array:'.implode(',', WritingRubric::CRITERIA)], 'comment' => ['nullable', 'string', 'max:5000']];
        foreach (WritingRubric::CRITERIA as $key) {
            $rules["criteria.$key"] = ['required', 'numeric', 'min:0', 'max:9', 'multiple_of:0.5'];
        }

        return $rules;
    }

    protected function prepareForValidation(): void
    {
        $this->stripTags(['comment']);
    }

    /** @return array<string, float> */
    public function criteria(): array
    {
        return array_map('floatval', $this->validated('criteria'));
    }
}
