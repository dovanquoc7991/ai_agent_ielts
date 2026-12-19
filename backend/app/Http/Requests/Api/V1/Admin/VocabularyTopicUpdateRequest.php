<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/** Renames a topic everywhere (English and/or Vietnamese name). The slug never changes. */
class VocabularyTopicUpdateRequest extends AdminRequest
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
            'name' => ['required_without:name_vi', 'string', 'min:1', 'max:80', Rule::unique('vocab_topics', 'name_en')->where(fn ($q) => $q->where('slug', '!=', (string) $this->route('slug')))],
            'name_vi' => ['required_without:name', 'string', 'min:1', 'max:80'],
        ];
    }
}
