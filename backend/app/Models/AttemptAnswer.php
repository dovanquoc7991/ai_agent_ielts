<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One row per attempt and question, created by the first answer or flag. `answer` is `{"text": "..."}` or null. */
class AttemptAnswer extends Model
{
    protected $fillable = [
        'exam_attempt_id', 'question_id', 'answer', 'client_seq', 'is_flagged', 'answered_at', 'is_correct', 'marks_awarded', 'word_count',
    ];

    protected function casts(): array
    {
        return [
            'answer' => 'array',
            'client_seq' => 'integer',
            'is_flagged' => 'boolean',
            'answered_at' => 'datetime',
            'is_correct' => 'boolean',
            'marks_awarded' => 'decimal:1',
            'word_count' => 'integer',
        ];
    }

    /** The saved answer string or null. */
    public function text(): ?string
    {
        $text = $this->answer['text'] ?? null;

        return is_string($text) ? $text : null;
    }

    public function attempt(): BelongsTo
    {
        return $this->belongsTo(ExamAttempt::class, 'exam_attempt_id');
    }

    public function question(): BelongsTo
    {
        return $this->belongsTo(Question::class);
    }
}
