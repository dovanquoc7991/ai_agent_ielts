<?php

namespace App\Http\Requests\Api\V1\Exams;

use App\Services\Exams\ProgressService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ProgressSummaryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'range' => ['sometimes', Rule::in(ProgressService::RANGES)],
        ];
    }

    public function range(): string
    {
        return (string) ($this->validated('range') ?? 'month');
    }
}
