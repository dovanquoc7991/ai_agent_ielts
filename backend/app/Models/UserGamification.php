<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One summary row per learner, created lazily. Level is a pure function of xp_total (config thresholds). */
class UserGamification extends Model
{
    use HasFactory;

    protected $table = 'user_gamification';

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    public const CREATED_AT = null;

    protected $fillable = ['user_id', 'xp_total', 'level'];

    protected function casts(): array
    {
        return ['xp_total' => 'integer', 'level' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
