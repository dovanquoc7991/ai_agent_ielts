<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExamItem extends Model
{
    use HasFactory;

    protected $fillable = ['exam_part_id', 'position', 'question_group_id', 'number_start', 'number_end'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'number_start' => 'integer', 'number_end' => 'integer'];
    }

    public function part(): BelongsTo
    {
        return $this->belongsTo(ExamPart::class, 'exam_part_id');
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(QuestionGroup::class, 'question_group_id');
    }
}
