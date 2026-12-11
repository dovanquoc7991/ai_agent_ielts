<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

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
        if (is_array($this->input('source_ref')) && is_string($this->input('source_ref.context_sentence'))) {
            $merge['source_ref'] = $this->input('source_ref');
            $merge['source_ref']['context_sentence'] = VocabularyText::clean($this->input('source_ref.context_sentence'));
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
            // VOC-24/25: a word saved from a finished attempt's Reading passage or Listening transcript.
            'source' => ['nullable', 'string', Rule::in(['READING', 'LISTENING']), 'required_with:source_ref'],
            'source_ref' => ['nullable', 'array:attempt_id,question_number,context_sentence', 'required_with:source'],
            'source_ref.attempt_id' => ['required_with:source_ref', 'string', 'size:26'],
            'source_ref.question_number' => ['nullable', 'integer', 'min:1', 'max:200'],
            'source_ref.context_sentence' => ['nullable', 'string', 'max:300'],
        ];
    }
}
