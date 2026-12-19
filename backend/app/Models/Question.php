<?php

namespace App\Models;

use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Question extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = ['public_id', 'question_group_id', 'position', 'marks', 'payload', 'slot_label'];

    protected function casts(): array
    {
        return ['payload' => 'array', 'position' => 'integer', 'marks' => 'integer'];
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(QuestionGroup::class, 'question_group_id');
    }

    public function answers(): HasMany
    {
        return $this->hasMany(QuestionAnswer::class)->orderBy('position')->orderBy('id');
    }

    public function recordings(): HasMany
    {
        return $this->hasMany(SpeakingRecording::class);
    }

    public function explanation(): HasOne
    {
        return $this->hasOne(QuestionExplanation::class);
    }
}
