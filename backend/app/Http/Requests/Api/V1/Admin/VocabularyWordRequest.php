<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/** Create/update of a bank word with its senses and topic slugs (DRAFT workflow, status changes use their own endpoint). */
class VocabularyWordRequest extends AdminRequest
{
    private const WORD_TEXT = ['headword', 'pos', 'ipa_uk', 'ipa_us', 'usage_note_en', 'usage_note_vi', 'source', 'licence'];

    private const SENSE_TEXT = ['definition_en', 'meaning_vi', 'example_en', 'example_vi'];

    private const SENSE_LISTS = ['collocations', 'synonyms', 'antonyms'];

    protected function prepareForValidation(): void
    {
        $merge = [];
        foreach (self::WORD_TEXT as $k) {
            if (is_string($this->input($k))) {
                $merge[$k] = $k === 'pos' ? VocabularyText::pos($this->input($k)) : VocabularyText::clean($this->input($k));
            }
        }
        if (is_string($this->input('cefr'))) {
            $merge['cefr'] = mb_strtoupper(trim($this->input('cefr')));
        }
        foreach (['word_family'] as $list) {
            if (is_array($this->input($list))) {
                $merge[$list] = $this->cleanList($this->input($list));
            }
        }
        if (is_array($this->input('senses'))) {
            $senses = [];
            foreach ($this->input('senses') as $s) {
                if (! is_array($s)) {
                    $senses[] = $s;

                    continue;
                }
                foreach (self::SENSE_TEXT as $k) {
                    if (is_string($s[$k] ?? null)) {
                        $s[$k] = VocabularyText::clean($s[$k]);
                    }
                }
                foreach (self::SENSE_LISTS as $k) {
                    if (is_array($s[$k] ?? null)) {
                        $s[$k] = $this->cleanList($s[$k]);
                    }
                }
                $senses[] = $s;
            }
            $merge['senses'] = $senses;
        }
        $this->merge($merge);
    }

    /** @return array<int, mixed> strings cleaned, empty ones dropped; non-strings are left for validation to reject */
    private function cleanList(array $items): array
    {
        $out = [];
        foreach ($items as $i) {
            $i = is_string($i) ? VocabularyText::clean($i) : $i;
            if ($i !== '') {
                $out[] = $i;
            }
        }

        return $out;
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';
        $band = ['sometimes', 'nullable', 'numeric', 'between:0,9', 'multiple_of:0.5'];
        $list = ['sometimes', 'nullable', 'array', 'max:20'];

        return [
            'headword' => [$req, 'string', 'min:1', 'max:120'],
            'pos' => [$req, 'string', 'min:1', 'max:24', 'regex:/^[a-z][a-z .\-]*$/'],
            'ipa_uk' => ['sometimes', 'nullable', 'string', 'max:80'],
            'ipa_us' => ['sometimes', 'nullable', 'string', 'max:80'],
            'cefr' => ['sometimes', 'nullable', Rule::in(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])],
            'band_min' => $band,
            'band_max' => array_merge($band, ['gte:band_min']),
            'frequency_rank' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:1000000'],
            'word_family' => $list,
            'word_family.*' => ['string', 'max:100'],
            'usage_note_en' => ['sometimes', 'nullable', 'string', 'max:300'],
            'usage_note_vi' => ['sometimes', 'nullable', 'string', 'max:300'],
            'source' => [$req, 'string', 'min:1', 'max:160'],
            'licence' => [$req, 'string', 'min:1', 'max:80'],
            'topics' => ['sometimes', 'array', 'max:10'],
            'topics.*' => ['string', 'distinct', 'exists:vocab_topics,slug'],
            'senses' => ['sometimes', 'array', 'max:10'],
            'senses.*' => ['array'],
            'senses.*.definition_en' => ['required', 'string', 'min:1', 'max:1000'],
            'senses.*.meaning_vi' => ['required', 'string', 'min:1', 'max:1000'],
            'senses.*.example_en' => ['sometimes', 'nullable', 'string', 'max:300'],
            'senses.*.example_vi' => ['sometimes', 'nullable', 'string', 'max:300'],
            'senses.*.collocations' => $list,
            'senses.*.collocations.*' => ['string', 'max:100'],
            'senses.*.synonyms' => $list,
            'senses.*.synonyms.*' => ['string', 'max:100'],
            'senses.*.antonyms' => $list,
            'senses.*.antonyms.*' => ['string', 'max:100'],
        ];
    }

    /** Validated fields only; sense rows are limited to known keys. */
    public function payload(): array
    {
        $data = $this->validated();
        if (isset($data['senses'])) {
            $keys = array_flip([...self::SENSE_TEXT, ...self::SENSE_LISTS]);
            $data['senses'] = array_map(fn (array $s) => array_intersect_key($s, $keys), $data['senses']);
        }

        return $data;
    }
}
