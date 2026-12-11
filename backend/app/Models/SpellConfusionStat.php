<?php

namespace App\Models;

use App\Enums\SpellConfusionKind;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Composite primary key (user_id, kind, expected, actual); `actual` '' = missed. Write through upsert, rebuildable from the log. */
class SpellConfusionStat extends Model
{
    use HasFactory;

    protected $primaryKey = null;

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = ['user_id', 'kind', 'expected', 'actual', 'count', 'last_at'];

    protected function casts(): array
    {
        return ['kind' => SpellConfusionKind::class, 'count' => 'integer', 'last_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
