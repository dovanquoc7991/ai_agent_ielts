<?php

namespace App\Http\Requests\Api\V1\Exams;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

/** Autosave batch (EXAM_ENGINE_ARCHITECTURE section 7). Unknown item keys are rejected. */
class SaveAnswersRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'client_id' => ['required', 'string', 'regex:/^[A-Za-z0-9-]{8,36}$/'],
            'answers' => ['required', 'array', 'min:1', 'max:60'],
        ] + $this->itemRules() + $this->positionRules();
    }

    /** @return array<string, list<string>> */
    protected function itemRules(): array
    {
        return [
            'answers.*' => ['array:question_id,client_seq,value,flagged'],
            'answers.*.question_id' => ['required', 'string', 'size:26', 'alpha_num'],
            'answers.*.client_seq' => ['required', 'integer', 'min:1', 'max:4294967295'],
            'answers.*.value' => ['sometimes', 'nullable', 'string', 'max:'.(int) config('exam.writing.max_chars')],
            'answers.*.flagged' => ['sometimes', 'boolean'],
        ];
    }

    /** @return array<string, list<string>> */
    protected function positionRules(): array
    {
        return [
            'last_position' => ['sometimes', 'nullable', 'array:question_id,number,part'],
            'last_position.question_id' => ['sometimes', 'nullable', 'string', 'size:26', 'alpha_num'],
            'last_position.number' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:1000'],
            'last_position.part' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            foreach ((array) $this->input('answers', []) as $i => $item) {
                if (is_array($item) && ! array_key_exists('value', $item) && ! array_key_exists('flagged', $item)) {
                    $validator->errors()->add("answers.$i", 'Send at least one of value or flagged.');
                }
            }
        }];
    }

    /** @return list<array<string, mixed>> */
    public function items(): array
    {
        return array_values((array) $this->validated('answers', []));
    }

    /** @return array<string, mixed>|null */
    public function lastPosition(): ?array
    {
        $position = $this->validated('last_position');

        return is_array($position) && $position !== [] ? $position : null;
    }
}
