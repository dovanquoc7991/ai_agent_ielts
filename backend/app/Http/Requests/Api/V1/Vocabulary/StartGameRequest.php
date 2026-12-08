<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use App\Enums\GameDifficulty;
use App\Enums\GameSourceKind;
use App\Enums\GameType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** POST /vocabulary/games. A deck is a ULID, a topic a slug; MY_WORDS takes no reference. */
class StartGameRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $kind = $this->input('source_kind');

        return [
            'game' => ['required', 'string', Rule::enum(GameType::class)],
            'source_kind' => ['required', 'string', Rule::enum(GameSourceKind::class)],
            'source_ref' => [Rule::requiredIf(in_array($kind, ['DECK', 'TOPIC'], true)), 'nullable', 'string', 'max:40',
                $kind === 'TOPIC' ? 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/' : ($kind === 'DECK' ? 'size:26' : 'string')],
            'difficulty' => ['sometimes', 'nullable', 'string', Rule::enum(GameDifficulty::class)],
            'round_count' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:'.(int) config('vocabulary.games.round_count_max', 20)],
        ];
    }
}
