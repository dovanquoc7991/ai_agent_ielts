<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Vocabulary\DeckCoverService;
use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/** Create/update of a system deck; `topic` is a topic slug. Status changes use their own endpoint. */
class VocabularyDeckRequest extends AdminRequest
{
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
            'topic' => ['sometimes', 'nullable', 'string', 'exists:vocab_topics,slug'],
            'level' => ['sometimes', 'nullable', Rule::in(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])],
            'position' => ['sometimes', 'integer', 'min:0', 'max:1000000'],
        ] + DeckCoverService::rules();
    }
}
