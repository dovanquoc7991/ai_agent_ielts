<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ExamMode;
use Illuminate\Validation\Rule;

class ExamPreviewRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'mode' => ['sometimes', Rule::enum(ExamMode::class)],
            'include_keys' => ['sometimes', 'boolean'],
        ];
    }
}
