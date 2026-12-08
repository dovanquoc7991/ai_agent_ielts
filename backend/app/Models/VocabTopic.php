<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class VocabTopic extends Model
{
    use HasFactory;

    public $timestamps = false;

    protected $fillable = ['slug', 'name_en', 'name_vi', 'position'];

    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    public function words(): BelongsToMany
    {
        return $this->belongsToMany(VocabWord::class, 'vocab_word_topic', 'topic_id', 'word_id');
    }
}
