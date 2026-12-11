<?php

namespace App\Models;

use App\Enums\SpellCategory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** `answer_key` is server-side only and must not be serialised before the session is submitted. */
class SpellItem extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = [
        'session_id', 'position', 'category', 'script', 'answer_key', 'answer_given', 'is_correct', 'diff',
        'error_tags', 'plays', 'assisted', 'response_ms',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'category' => SpellCategory::class,
            'script' => 'array',
            'answer_key' => 'array',
            'is_correct' => 'boolean',
            'assisted' => 'boolean',
            'diff' => 'array',
            'error_tags' => 'array',
            'plays' => 'integer',
            'response_ms' => 'integer',
        ];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(SpellSession::class, 'session_id');
    }
}
