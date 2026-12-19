<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Speaking\SpeakingRubric;

/** Examiner scoring of a Speaking question: four criterion bands in half steps and an optional comment. */
class SpeakingScoreRequest extends AdminRequest
{
    public function rules(): array
    {
        $rules = ['criteria' => ['required', 'array:'.implode(',', SpeakingRubric::CRITERIA)], 'comment' => ['nullable', 'string', 'max:5000']];
        foreach (SpeakingRubric::CRITERIA as $key) {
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
