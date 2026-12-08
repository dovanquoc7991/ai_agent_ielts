<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\VocabDeckStatus;
use App\Enums\VocabWordStatus;
use Illuminate\Validation\Rule;

/** Status change of a word or a system deck; the route default `kind` is `word` or `deck`. */
class VocabularyStatusRequest extends AdminRequest
{
    public function rules(): array
    {
        $enum = $this->route()?->defaults['kind'] === 'deck' ? VocabDeckStatus::class : VocabWordStatus::class;

        return ['status' => ['required', 'string', Rule::in(array_column($enum::cases(), 'value'))]];
    }
}
