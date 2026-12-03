<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** The answer key. Only admin resources and (later) server-side scoring may read this model. */
class QuestionAnswer extends Model
{
    use HasFactory;

    protected $fillable = ['question_id', 'value', 'normalized', 'position', 'is_primary', 'meta'];

    protected function casts(): array
    {
        return ['is_primary' => 'boolean', 'meta' => 'array', 'position' => 'integer'];
    }

    public function question(): BelongsTo
    {
        return $this->belongsTo(Question::class);
    }
}
