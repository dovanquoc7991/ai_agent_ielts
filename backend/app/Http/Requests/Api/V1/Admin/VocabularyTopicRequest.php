<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/** Create/update of a vocabulary topic. */
class VocabularyTopicRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $merge = [];
        foreach (['name_en', 'name_vi'] as $k) {
            if (is_string($this->input($k))) {
                $merge[$k] = VocabularyText::clean($this->input($k));
            }
        }
        $this->merge($merge);
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'slug' => [$req, 'string', 'max:60', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('vocab_topics', 'slug')->ignore((int) $this->route('id') ?: null)],
            'name_en' => [$req, 'string', 'min:1', 'max:80'],
            'name_vi' => [$req, 'string', 'min:1', 'max:80'],
            'position' => ['sometimes', 'integer', 'min:0', 'max:65535'],
        ];
    }
}
