<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use App\Services\Vocabulary\TopicWordService;
use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/** One word of an IELTS topic, with the keys of the vocabulary JSON, and its level (Basic, Fundamental, Advanced). */
class VocabularyWordRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->merge(self::clean($this->all()));
    }

    public function rules(): array
    {
        // Adding to an IELTS topic needs a level; editing keeps the current one (or none, for a word of a pack station) without it.
        return ['level' => [$this->isMethod('POST') ? 'required' : 'nullable', 'string', Rule::in(IeltsVocabLevel::labels())]] + self::wordRules();
    }

    public function level(): ?IeltsVocabLevel
    {
        $level = $this->validated('level');

        return $level ? IeltsVocabLevel::fromLabel($level) : null;
    }

    public function word(): array
    {
        return array_intersect_key($this->validated(), array_flip(TopicWordService::FIELDS));
    }

    /** Plain text in every field, empty examples dropped. Wrong types are left for the rules to reject. */
    public static function clean(array $word): array
    {
        foreach (['word', 'part_of_speech', 'ipa_uk', 'vietnamese_meaning', 'english_definition'] as $k) {
            if (is_string($word[$k] ?? null)) {
                $word[$k] = $k === 'part_of_speech' ? VocabularyText::pos($word[$k]) : VocabularyText::clean($word[$k]);
            }
        }
        if (($word['ipa_uk'] ?? null) === '') {
            $word['ipa_uk'] = null;
        }
        if (is_array($word['examples'] ?? null)) {
            $word['examples'] = array_values(array_filter(array_map(fn ($e) => is_string($e) ? VocabularyText::clean($e) : $e, $word['examples']), fn ($e) => $e !== '' && $e !== null));
        }

        return $word;
    }

    /** @return array<string, array<int, mixed>> */
    public static function wordRules(string $prefix = ''): array
    {
        return [
            $prefix.'word' => ['required', 'string', 'max:120', 'regex:/[\p{L}\p{N}]/u'],
            $prefix.'part_of_speech' => ['required', 'string', 'max:24', 'regex:/^[a-z][a-z .\-\/()]*$/'],
            $prefix.'ipa_uk' => ['nullable', 'string', 'max:80'],
            $prefix.'vietnamese_meaning' => ['required', 'string', 'max:1000'],
            $prefix.'english_definition' => ['required', 'string', 'max:1000'],
            $prefix.'examples' => ['required', 'array', 'min:1', 'max:10'],
            $prefix.'examples.*' => ['string', 'max:300'],
        ];
    }
}
