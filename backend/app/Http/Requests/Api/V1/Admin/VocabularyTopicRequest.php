<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/** A new IELTS vocabulary topic: slug (kebab-case, unique), English and Vietnamese name. */
class VocabularyTopicRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        foreach (['name', 'name_vi'] as $k) {
            if (is_string($this->input($k))) {
                $this->merge([$k => VocabularyText::clean($this->input($k))]);
            }
        }
    }

    public function rules(): array
    {
        return [
            'slug' => ['required', 'string', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/', 'max:60', Rule::unique('vocab_topics', 'slug')],
            'name' => ['required', 'string', 'max:80', Rule::unique('vocab_topics', 'name_en')],
            'name_vi' => ['required', 'string', 'max:80'],
        ];
    }
}
