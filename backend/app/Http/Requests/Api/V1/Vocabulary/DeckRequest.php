<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Services\Vocabulary\DeckCoverService;
use App\Services\Vocabulary\VocabularyText;
use Illuminate\Foundation\Http\FormRequest;

/** Create (POST) and update (PATCH) of a personal deck. */
class DeckRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $merge = [];
        foreach (['title', 'description'] as $k) {
            if (is_string($this->input($k))) {
                $merge[$k] = VocabularyText::clean($this->input($k));
            }
        }
        if ($this->has('remove_cover')) {
            $merge['remove_cover'] = DeckCoverService::normalizeFlag($this->input('remove_cover'));
        }
        $this->merge($merge);
    }

    public function messages(): array
    {
        return DeckCoverService::messages();
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'min:1', 'max:120'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
        ] + DeckCoverService::rules();
    }
}
