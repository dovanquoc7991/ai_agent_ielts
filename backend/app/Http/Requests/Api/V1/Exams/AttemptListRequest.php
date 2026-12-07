<?php

namespace App\Http\Requests\Api\V1\Exams;

use App\Enums\AttemptStatus;
use App\Enums\ExamMode;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AttemptListRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'status' => ['sometimes', Rule::in(array_column(AttemptStatus::cases(), 'value'))],
            'mode' => ['sometimes', Rule::in(array_column(ExamMode::cases(), 'value'))],
            'counted' => ['sometimes', 'boolean'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:30'],
        ];
    }

    public function perPage(): int
    {
        return min(30, max(1, (int) $this->input('per_page', 15)));
    }
}
