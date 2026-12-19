<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Create (POST) or change (PATCH) a vocabulary type: IELTS, TOEIC, Conversation or a new one. The slug cannot change later. */
class VocabularyGroupRequest extends AdminRequest
{
    public const ARTS = ['ielts', 'toeic', 'talk', 'generic'];

    protected function prepareForValidation(): void
    {
        $this->stripTags(['name_en', 'name_vi', 'lead_en', 'lead_vi']);
    }

    public function rules(): array
    {
        $create = $this->isMethod('POST');
        $req = $create ? 'required' : 'sometimes';

        return [
            'slug' => $create ? ['required', 'string', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/', 'max:40'] : ['prohibited'],
            'name_en' => [$req, 'string', 'min:1', 'max:80'],
            'name_vi' => [$req, 'string', 'min:1', 'max:80'],
            'lead_en' => ['nullable', 'string', 'max:160'],
            'lead_vi' => ['nullable', 'string', 'max:160'],
            'art' => ['sometimes', 'string', 'in:'.implode(',', self::ARTS)],
            'visible' => ['sometimes', 'boolean'],
            'position' => ['sometimes', 'integer', 'between:1,32000'],
        ];
    }
}
