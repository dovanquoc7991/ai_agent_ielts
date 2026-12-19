<?php

namespace App\Http\Requests\Api\V1\Admin;

use Illuminate\Validation\Rule;

/** Moves a word to another station of the same pack. */
class VocabularyMoveWordRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['to_station' => ['required', 'string', 'size:26', Rule::exists('vocab_decks', 'public_id')]];
    }
}
