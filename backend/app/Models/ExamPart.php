<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExamPart extends Model
{
    use HasFactory;

    protected $fillable = ['exam_section_id', 'position', 'label', 'passage_id', 'instruction'];

    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    public function section(): BelongsTo
    {
        return $this->belongsTo(ExamSection::class, 'exam_section_id');
    }

    public function passage(): BelongsTo
    {
        return $this->belongsTo(Passage::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(ExamItem::class)->orderBy('position');
    }
}
