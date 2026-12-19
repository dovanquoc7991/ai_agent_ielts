<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Spreads the words of a pack evenly over its stations: `rebalance` the words in them, or `append` new `word_ids`. */
class VocabularyDistributeRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'mode' => ['sometimes', 'in:rebalance,append'],
            'stations' => ['nullable', 'array', 'list', 'min:1', 'max:1000'],
            'stations.*' => ['string', 'size:26'],
            'word_ids' => ['required_if:mode,append', 'nullable', 'array', 'list', 'max:1000'],
            'word_ids.*' => ['string', 'size:26'],
            'words_per_station' => ['nullable', 'integer', 'between:1,500'],
            'dry_run' => ['sometimes', 'boolean'],
            'confirm' => ['sometimes', 'boolean'],
        ];
    }

    /** @return array{mode: string, stations: list<string>|null, word_ids: list<string>|null, words_per_station: int|null, dry_run: bool, confirm: bool} */
    public function options(): array
    {
        return [
            'mode' => $this->validated('mode', 'rebalance'), 'stations' => $this->validated('stations'), 'word_ids' => $this->validated('word_ids'),
            'words_per_station' => $this->validated('words_per_station'), 'dry_run' => $this->boolean('dry_run'), 'confirm' => $this->boolean('confirm'),
        ];
    }
}
