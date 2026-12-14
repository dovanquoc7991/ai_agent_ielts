<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Foundation\Http\FormRequest;

/** Clone of a visible deck into a personal one; the title is optional (the deck's own title is the default). */
class DeckCloneRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('title'))) {
            $this->merge(['title' => VocabularyText::clean($this->input('title'))]);
        }
    }

    public function rules(): array
    {
        return ['title' => ['sometimes', 'string', 'min:1', 'max:120']];
    }
}
