<?php

namespace App\Models;

use App\Enums\SpellCategory;
use App\Enums\SpellConfusionKind;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Append-only (expected, actual) log; `actual` null means the character was missed. No raw answers (SPL-30). */
class SpellConfusion extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = ['user_id', 'session_item_id', 'kind', 'expected', 'actual', 'category', 'occurred_at'];

    protected function casts(): array
    {
        return [
            'kind' => SpellConfusionKind::class,
            'category' => SpellCategory::class,
            'occurred_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(SpellItem::class, 'session_item_id');
    }
}
