<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One row per learner, created lazily; the user id is the primary key. */
class UserLearningSetting extends Model
{
    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['user_id', 'daily_new_cards', 'accent', 'show_vi', 'sound', 'speech_rate'];

    protected function casts(): array
    {
        return [
            'daily_new_cards' => 'integer',
            'show_vi' => 'boolean',
            'sound' => 'boolean',
            'speech_rate' => 'decimal:1',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
