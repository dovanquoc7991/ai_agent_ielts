<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Composite primary key (user_id, day_key): write through upsert/insert-or-ignore and query builders, not find()/save() on an existing row. */
class DailyActivity extends Model
{
    use HasFactory;

    protected $table = 'daily_activity';

    protected $primaryKey = null;

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = ['user_id', 'day_key', 'reviews', 'game_rounds', 'lab_sessions', 'xp', 'goal_met', 'study_seconds'];

    protected function casts(): array
    {
        return [
            'day_key' => 'date',
            'reviews' => 'integer',
            'game_rounds' => 'integer',
            'lab_sessions' => 'integer',
            'xp' => 'integer',
            'goal_met' => 'boolean',
            'study_seconds' => 'integer',
            'ranked_xp' => 'integer',
            'ranked_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
