<?php

namespace App\Models;

use App\Enums\PackStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A level group of a type ("50 basic words"); its stations are the system decks with this pack_id. */
class VocabPack extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = ['group_id', 'slug', 'name_en', 'name_vi', 'description_en', 'description_vi', 'difficulty', 'range_label', 'target_words', 'art', 'status', 'position'];

    protected function casts(): array
    {
        return ['status' => PackStatus::class, 'difficulty' => 'integer', 'target_words' => 'integer', 'position' => 'integer'];
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(VocabGroup::class, 'group_id');
    }

    /** Stations in map order. */
    public function decks(): HasMany
    {
        return $this->hasMany(VocabDeck::class, 'pack_id')->orderBy('position')->orderBy('id');
    }

    public function stations(): HasMany
    {
        return $this->decks();
    }
}
