<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\PackStatus;

/**
 * Create (POST, always DRAFT) or change (PATCH) a vocabulary pack. `status` moves a pack between DRAFT and PUBLISHED (also
 * restores an ARCHIVED one); archiving is DELETE. The slug cannot change later.
 */
class VocabularyPackRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['name_en', 'name_vi', 'description_en', 'description_vi', 'range_label']);
    }

    public function rules(): array
    {
        $create = $this->isMethod('POST');
        $req = $create ? 'required' : 'sometimes';

        return [
            'slug' => $create ? ['required', 'string', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/', 'max:60'] : ['prohibited'],
            'name_en' => [$req, 'string', 'min:1', 'max:100'],
            'name_vi' => [$req, 'string', 'min:1', 'max:100'],
            'description_en' => ['nullable', 'string', 'max:255'],
            'description_vi' => ['nullable', 'string', 'max:255'],
            'difficulty' => [$req, 'integer', 'between:1,5'],
            'range_label' => ['nullable', 'string', 'max:40'],
            'target_words' => ['nullable', 'integer', 'between:1,32000'],
            'art' => ['nullable', 'string', 'in:'.implode(',', VocabularyGroupRequest::ARTS)],
            'status' => $create ? ['prohibited'] : ['sometimes', 'in:'.PackStatus::DRAFT->value.','.PackStatus::PUBLISHED->value],
        ];
    }
}
