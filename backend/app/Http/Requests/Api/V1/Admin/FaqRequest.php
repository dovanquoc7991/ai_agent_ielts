<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Models\Faq;
use Illuminate\Validation\Rule;

/** Create/update (POST/PATCH) and reorder (POST /faqs/reorder) of FAQ entries. */
class FaqRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['question', 'answer']);
    }

    public function rules(): array
    {
        if ($this->route('faq_action') === 'reorder') {
            return [
                'scope' => ['sometimes', Rule::in(Faq::SCOPES)],
                'ids' => ['required', 'array', 'min:1', 'max:200'],
                'ids.*' => ['integer', 'distinct', Rule::exists('faqs', 'id')],
            ];
        }
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'question' => [$req, 'string', 'min:3', 'max:255'],
            'answer' => [$req, 'string', 'min:3', 'max:5000'],
            'scope' => [$req, Rule::in(Faq::SCOPES)],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
