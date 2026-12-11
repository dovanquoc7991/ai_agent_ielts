<?php

namespace App\Models;

use App\Enums\SpellCategory;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/** Global admin-managed pool the item generator draws from (architecture 1.6, 4.1). */
class SpellPoolEntry extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'category', 'value', 'locale_tags', 'difficulty', 'spoken_hint', 'clip_refs', 'enabled', 'source', 'licence',
    ];

    protected function casts(): array
    {
        return [
            'category' => SpellCategory::class,
            'locale_tags' => 'array',
            'difficulty' => 'integer',
            'clip_refs' => 'array',
            'enabled' => 'boolean',
        ];
    }
}
