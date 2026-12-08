<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Foundation\Http\FormRequest;

/** POST /vocabulary/my-words: either `word_id` (a bank word) or a custom word (`term` + `meaning`). */
class SaveWordRequest extends FormRequest
{
    private const TEXT = ['term', 'pos', 'meaning', 'example', 'note'];

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $merge = [];
        foreach (self::TEXT as $k) {
            if (is_string($this->input($k))) {
                $merge[$k] = VocabularyText::clean($this->input($k));
            }
        }
        $this->merge($merge);
    }

    public function rules(): array
    {
        return [
            'word_id' => ['nullable', 'string', 'size:26', 'required_without:term', 'prohibits:term,pos,meaning,example'],
            'term' => ['required_without:word_id', 'string', 'min:1', 'max:120'],
            'pos' => ['nullable', 'string', 'max:24', 'regex:/^[A-Za-z][A-Za-z .\-]*$/'],
            'meaning' => ['required_without:word_id', 'string', 'min:1', 'max:1000'],
            'example' => ['nullable', 'string', 'max:300'],
            'note' => ['nullable', 'string', 'max:300'],
        ];
    }
}
