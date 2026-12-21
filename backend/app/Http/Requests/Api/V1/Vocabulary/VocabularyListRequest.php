<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Enums\UserWordSource;
use App\Enums\UserWordState;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Filters and paging of the learner list endpoints; `resource` (words, my_words, decks) is set by each route. */
class VocabularyListRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $enum = fn (string $e) => Rule::in(array_column($e::cases(), 'value'));
        $common = [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:'.$this->maxPerPage()],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
        ];

        return $common + match ($this->route()?->defaults['resource'] ?? '') {
            'words' => [
                'topic' => ['sometimes', 'string', 'max:60', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
                'cefr' => ['sometimes', Rule::in(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])],
                'pos' => ['sometimes', 'string', 'max:24'],
            ],
            'my_words' => [
                'state' => ['sometimes', $enum(UserWordState::class)],
                'source' => ['sometimes', $enum(UserWordSource::class)],
                'deck' => ['sometimes', 'string', 'size:26'],
                'due' => ['sometimes', 'boolean'],
                'missed' => ['sometimes', 'boolean'],
                'sort' => ['sometimes', Rule::in(['recent', 'alpha'])],
            ],
            'decks' => [
                'sort' => ['sometimes', Rule::in(['newest', 'alpha', 'words'])],
                'scope' => ['sometimes', Rule::in(['all', 'mine'])],
                'word' => ['sometimes', 'string', 'size:26'],
            ],
            default => [],
        };
    }

    /** Deck pickers load every deck at once: 300 IELTS station decks (and any other published stations) plus the learner's own (config `vocabulary.limits.decks`). */
    private function maxPerPage(): int
    {
        return ($this->route()?->defaults['resource'] ?? '') === 'decks' ? 500 : 50;
    }

    public function perPage(int $default = 20): int
    {
        return min($this->maxPerPage(), max(1, (int) $this->input('per_page', $default)));
    }
}
