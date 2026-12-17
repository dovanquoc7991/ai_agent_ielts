<?php

namespace App\Models;

use App\Enums\DeckStepKind;
use Illuminate\Database\Eloquent\Model;

/** A practice session or quiz of a system deck the learner has finished at least once; `updated_at` is the latest run. */
class VocabDeckStep extends Model
{
    protected $fillable = ['user_id', 'deck_id', 'kind', 'number', 'best_correct', 'total', 'completed_at'];

    protected function casts(): array
    {
        return [
            'kind' => DeckStepKind::class,
            'number' => 'integer',
            'best_correct' => 'integer',
            'total' => 'integer',
            'completed_at' => 'datetime',
        ];
    }
}
