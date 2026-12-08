<?php

namespace App\Models;

use App\Enums\UserWordSource;
use App\Enums\UserWordState;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A learner's saved word and its SRS state. A missing part of speech is stored as '' so the
 * unique(user_id, term_key, pos) key rejects duplicates; saving a removed word restores the soft-deleted row.
 */
class UserWord extends Model
{
    use HasFactory, HasPublicId, SoftDeletes;

    protected $fillable = [
        'user_id', 'word_id', 'term', 'term_key', 'pos', 'meaning', 'example', 'note', 'source', 'source_ref',
        'context_sentence', 'state', 'box', 'due_on', 'reps', 'lapses', 'consecutive_correct', 'last_failed_on',
        'last_reviewed_at', 'leech', 'suspended', 'times_correct', 'times_wrong',
    ];

    protected $attributes = ['pos' => ''];

    protected function casts(): array
    {
        return [
            'source' => UserWordSource::class,
            'state' => UserWordState::class,
            'source_ref' => 'array',
            'box' => 'integer',
            'due_on' => 'date',
            'last_failed_on' => 'date',
            'last_reviewed_at' => 'datetime',
            'reps' => 'integer',
            'lapses' => 'integer',
            'consecutive_correct' => 'integer',
            'times_correct' => 'integer',
            'times_wrong' => 'integer',
            'leech' => 'boolean',
            'suspended' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function word(): BelongsTo
    {
        return $this->belongsTo(VocabWord::class, 'word_id');
    }
}
