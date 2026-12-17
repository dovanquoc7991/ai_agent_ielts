<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VocabSense extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = [
        'word_id', 'position', 'definition_en', 'meaning_vi', 'examples', 'example_vi', 'collocations', 'synonyms',
        'antonyms',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'examples' => 'array',
            'collocations' => 'array',
            'synonyms' => 'array',
            'antonyms' => 'array',
        ];
    }

    /** The first example sentence, where only one is shown. */
    protected function exampleEn(): Attribute
    {
        return Attribute::get(fn () => $this->examples[0] ?? null);
    }

    public function word(): BelongsTo
    {
        return $this->belongsTo(VocabWord::class, 'word_id');
    }
}
