<?php

namespace App\Http\Requests\Api\V1\Writing;

use App\Enums\FeedbackLanguage;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RequestEvaluationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return ['feedback_language' => ['sometimes', 'nullable', Rule::in(array_column(FeedbackLanguage::cases(), 'value'))]];
    }

    public function language(): ?FeedbackLanguage
    {
        return FeedbackLanguage::tryFrom((string) $this->validated('feedback_language'));
    }
}
