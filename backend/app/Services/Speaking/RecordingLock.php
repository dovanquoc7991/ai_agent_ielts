<?php

namespace App\Services\Speaking;

use App\Enums\RecordingStatus;
use App\Enums\ScoringScope;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\ScoringRecord;
use App\Models\SpeakingRecording;
use Carbon\CarbonInterface;

/**
 * Submit/expiry hook (SPEAKING_RECORDING_ARCHITECTURE section 8): locks the attempt's takes and opens one PENDING
 * examiner placeholder per Speaking question that has audio (attempt_answers row + scoring_records, like Writing).
 */
class RecordingLock
{
    /**
     * Runs inside the attempt row lock. Takes get `locked_at` and `retain_until = locked_at + retention_months`; takes
     * still uploading may finish within the upload grace. Returns whether any placeholder exists (result stays PARTIAL).
     */
    public function lock(ExamAttempt $locked, CarbonInterface $now): bool
    {
        $takes = SpeakingRecording::query()->forAttempt($locked)
            ->whereNotIn('status', [RecordingStatus::DISCARDED->value, RecordingStatus::DELETED->value])->lockForUpdate()->orderBy('id')->get();
        if ($takes->isEmpty()) {
            return false;
        }

        $retainUntil = $now->copy()->addMonths((int) config('exam.recordings.retention_months'));
        foreach ($takes->whereNull('locked_at') as $take) {
            $take->forceFill(['locked_at' => $now, 'retain_until' => $retainUntil])->save();
        }

        $awaiting = false;
        foreach ($takes->groupBy('question_id') as $questionId => $group) {
            $usable = $group->filter(fn (SpeakingRecording $t) => $t->status === RecordingStatus::COMPLETE || $t->last_segment_at !== null);
            if ($usable->isEmpty()) {
                continue;
            }
            $answer = AttemptAnswer::query()->firstOrNew(['exam_attempt_id' => $locked->id, 'question_id' => $questionId]);
            $answer->is_flagged ??= false;
            $answer->forceFill(['answer' => ['recording_id' => $usable->last()->public_id], 'answered_at' => $now])->save();
            ScoringRecord::create([
                'exam_attempt_id' => $locked->id,
                'attempt_answer_id' => $answer->id,
                'skill' => Skill::SPEAKING,
                'scope' => ScoringScope::SECTION,
                'source' => ScoringSource::EXAMINER,
                'status' => ScoringStatus::PENDING,
            ]);
            $awaiting = true;
        }

        return $awaiting;
    }
}
