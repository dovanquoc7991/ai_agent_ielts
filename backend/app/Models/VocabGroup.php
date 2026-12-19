<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A vocabulary type: IELTS, TOEIC, Conversation (table vocab_groups). Hidden with `visible`, never deleted. */
class VocabGroup extends Model
{
    use HasFactory;

    protected $fillable = ['slug', 'name_en', 'name_vi', 'lead_en', 'lead_vi', 'art', 'visible', 'position'];

    protected function casts(): array
    {
        return ['visible' => 'boolean', 'position' => 'integer'];
    }

    public function packs(): HasMany
    {
        return $this->hasMany(VocabPack::class, 'group_id')->orderBy('difficulty')->orderBy('position');
    }
}
