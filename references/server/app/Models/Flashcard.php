<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Flashcard extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'word',
        'definition',
        'example',
        'mastered',
        'difficulty',
        'last_reviewed',
        'review_count',
        'accuracy',
    ];

    protected $casts = [
        'mastered' => 'boolean',
        'last_reviewed' => 'datetime',
        'review_count' => 'integer',
        'accuracy' => 'float',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}