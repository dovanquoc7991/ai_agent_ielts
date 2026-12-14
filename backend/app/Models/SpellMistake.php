<?php

namespace App\Models;

use App\Enums\SpellCategory;
use Illuminate\Database\Eloquent\Model;

/** A spelling item the learner missed; `answer_key` is server-side only and never serialised. */
class SpellMistake extends Model
{
    protected $fillable = ['user_id', 'category', 'expected', 'level', 'script', 'answer_key', 'miss_count', 'last_missed_at', 'resolved_at'];

    protected function casts(): array
    {
        return [
            'category' => SpellCategory::class, 'level' => 'integer', 'script' => 'array', 'answer_key' => 'array', 'miss_count' => 'integer',
            'last_missed_at' => 'datetime', 'resolved_at' => 'datetime',
        ];
    }
}
