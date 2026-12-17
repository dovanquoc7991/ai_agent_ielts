<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use App\Services\Vocabulary\TopicWordService;
use Illuminate\Validation\Rule;

/**
 * The words of a whole topic as JSON, in the format of the vocabulary file: `levels: [{ name, words: [...] }]`. Other keys of
 * the file are ignored. `id` must be the topic itself when given, so that the JSON of another topic is not saved here.
 */
class VocabularyTopicWordsRequest extends AdminRequest
{
    public const MAX_WORDS = 200;

    protected function prepareForValidation(): void
    {
        $levels = $this->input('levels');
        if (! is_array($levels)) {
            return;
        }
        foreach ($levels as &$level) {
            if (is_array($level) && is_array($level['words'] ?? null)) {
                $level['words'] = array_map(fn ($w) => is_array($w) ? VocabularyWordRequest::clean($w) : $w, $level['words']);
            }
        }
        $this->merge(['levels' => $levels]);
    }

    public function rules(): array
    {
        return [
            'dry_run' => ['required', 'boolean'],
            'revision' => ['required', 'string', 'max:64'],
            'id' => ['sometimes', Rule::in([$this->route('slug')])],
            'levels' => ['required', 'array', 'list', 'max:3'],
            'levels.*' => ['array'],
            'levels.*.name' => ['required', 'string', 'distinct', Rule::in(IeltsVocabLevel::labels())],
            'levels.*.words' => ['present', 'array', 'list', 'max:'.self::MAX_WORDS],
            'levels.*.words.*' => ['array'],
            'levels.*.words.*.id' => ['nullable', 'string', 'max:64'],
        ] + VocabularyWordRequest::wordRules('levels.*.words.*.');
    }

    public function messages(): array
    {
        return ['id.in' => 'This JSON belongs to another topic.'];
    }

    /** @return list<array{name: string, words: list<array<string, mixed>>}> */
    public function levels(): array
    {
        $keys = array_flip(['id', ...TopicWordService::FIELDS]);

        // validated() builds lists in rule order, so a list where only some rows have an `id` comes back shuffled.
        $inOrder = function (array $list): array {
            ksort($list);

            return $list;
        };

        return array_map(fn (array $l) => [
            'name' => $l['name'],
            'words' => array_map(fn (array $w) => ['examples' => $inOrder($w['examples'])] + array_intersect_key($w, $keys), $inOrder($l['words'] ?? [])),
        ], $inOrder($this->validated('levels')));
    }
}
