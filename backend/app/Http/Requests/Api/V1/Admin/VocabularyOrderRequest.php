<?php

namespace App\Http\Requests\Api\V1\Admin;

/** A new order of packs, stations or station words: their public ids, first to last. Ids not listed follow in their old order. */
class VocabularyOrderRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['ids' => ['required', 'array', 'list', 'min:1', 'max:1000'], 'ids.*' => ['string', 'size:26']];
    }

    /** @return list<string> */
    public function ids(): array
    {
        return $this->validated('ids');
    }
}
