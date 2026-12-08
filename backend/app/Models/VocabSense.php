<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VocabSense extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = [
        'word_id', 'position', 'definition_en', 'meaning_vi', 'example_en', 'example_vi', 'collocations', 'synonyms',
        'antonyms',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'collocations' => 'array',
            'synonyms' => 'array',
            'antonyms' => 'array',
        ];
    }

    public function word(): BelongsTo
    {
        return $this->belongsTo(VocabWord::class, 'word_id');
    }
}
