<?php

namespace App\Http\Requests\Api\V1\Writing;

use Illuminate\Foundation\Http\FormRequest;

/** The student agrees to the disclosure version they were shown. */
class ConsentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return ['version' => ['required', 'string', 'in:'.config('exam.writing.ai.consent_version')]];
    }
}
