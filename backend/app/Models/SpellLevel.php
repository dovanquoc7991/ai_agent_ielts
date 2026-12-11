<?php

namespace App\Models;

use App\Enums\SpellCategory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Composite primary key (user_id, category): write through upsert, not find()/save() on an existing row. */
class SpellLevel extends Model
{
    use HasFactory;

    protected $primaryKey = null;

    public $incrementing = false;

    const CREATED_AT = null;

    protected $fillable = ['user_id', 'category', 'level', 'recent_pct'];

    protected function casts(): array
    {
        return ['category' => SpellCategory::class, 'level' => 'integer', 'recent_pct' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
