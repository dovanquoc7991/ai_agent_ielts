<?php

namespace App\Services\Speaking;

use App\Enums\AttemptStatus;
use App\Enums\QuestionType;
use App\Enums\RecordingDeleteReason;
use App\Enums\RecordingSegmentStatus;
use App\Enums\RecordingStatus;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Models\AttemptAnswer;
use App\Models\ExamAttempt;
use App\Models\Question;
use App\Models\RecordingSegment;
use App\Models\ScoringRecord;
use App\Models\SpeakingRecording;
use App\Models\User;
use App\Services\Exams\AttemptStateService;
use App\Support\AuditLogger;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Speaking recording pipeline (SPEAKING_RECORDING_ARCHITECTURE sections 3, 4, 8, 9): create a take, receive ordered
 * byte slices of ONE container stream, assemble them by stream copy (no ffmpeg), discard, delete and play back.
 * Lock order is attempt row, then recording row. Audio, transcripts and storage paths are never logged or returned.
 */
class RecordingService
{
    /** Container types accepted; the real type is established from magic bytes, never from the declared header. */
    public const MIMES = ['audio/webm', 'audio/ogg', 'audio/mp4'];

    private const EXTENSIONS = ['audio/webm' => 'webm', 'audio/ogg' => 'ogg', 'audio/mp4' => 'mp4'];

    private const OPEN = [RecordingStatus::RECORDING, RecordingStatus::UPLOADING];

    public function __construct(private readonly AttemptStateService $state) {}

    // ---------------------------------------------------------------------------------------------------------
    // Lookup
    // ---------------------------------------------------------------------------------------------------------

    /** The user's own recording (404 for anyone else's) with lazy attempt expiry applied. */
    public function findOwned(User $user, string $publicId): SpeakingRecording
    {
        $recording = SpeakingRecording::query()->where('public_id', $publicId)
            ->whereHas('attempt', fn ($q) => $q->where('user_id', $user->id))->with('attempt')->firstOrFail();
        $this->state->expireIfDue($recording->attempt);

        return $recording->refresh()->load('attempt');
    }

    // ---------------------------------------------------------------------------------------------------------
    // Create a take
    // ---------------------------------------------------------------------------------------------------------

    /** @return array{recording: SpeakingRecording, replayed: bool} */
    public function createTake(ExamAttempt $attempt, string $questionPublicId, string $clientRecordingId, string $mime): array
    {
        $question = $this->speakingQuestions($attempt)->first(fn (Question $q) => $q->public_id === $questionPublicId);
        if ($question === null) {
            throw ValidationException::withMessages(['question_id' => ['This is not a Speaking question of the attempt.']]);
        }
        if (! in_array($this->baseMime($mime), self::MIMES, true)) {
            throw ValidationException::withMessages(['mime_type' => ['Audio must be audio/webm, audio/ogg or audio/mp4.']]);
        }
        $replay = fn () => SpeakingRecording::query()->where('exam_attempt_id', $attempt->id)->where('question_id', $question->id)
            ->where('client_recording_id', $clientRecordingId)->first();
        if ($found = $replay()) {
            return ['recording' => $found, 'replayed' => true];
        }

        $outcome = DB::transaction(function () use ($attempt, $question, $clientRecordingId, $mime, $replay) {
            $locked = $this->state->lock($attempt);
            if ($found = $replay()) {
                return ['recording' => $found, 'replayed' => true];
            }
            if ($locked->status === AttemptStatus::IN_PROGRESS && $locked->isPastGrace()) {
                $this->state->finalize($locked, AttemptStatus::EXPIRED);

                return ['closed' => AttemptStatus::EXPIRED]; // committed: the late write is rejected after the expiry sticks
            }
            if ($locked->status !== AttemptStatus::IN_PROGRESS) {
                return ['closed' => $locked->status];
            }
            $this->assertOrder($locked, $question);

            foreach (SpeakingRecording::query()->forAttempt($locked)->whereIn('status', array_map(fn ($s) => $s->value, self::OPEN))->lockForUpdate()->get() as $open) {
                $idle = ($open->last_segment_at ?? $open->created_at)->lt(now()->subSeconds((int) config('exam.recordings.open_take_idle_seconds')));
                if (! $idle) {
                    throw ApiProblemException::conflict('recording_in_progress', 'Another recording of this attempt is still open. Finish or discard it first.');
                }
                $this->interrupt($open, 'superseded');
            }

            $takes = SpeakingRecording::query()->forAttempt($locked)->where('question_id', $question->id)->lockForUpdate()->get();
            if ($takes->count() >= SpeakingConfig::mode($locked->mode)['max_takes']) {
                throw ApiProblemException::conflict('take_limit_reached', 'No more recordings are allowed for this question.');
            }

            $recording = SpeakingRecording::create([
                'exam_attempt_id' => $locked->id,
                'question_id' => $question->id,
                'client_recording_id' => $clientRecordingId,
                'take_no' => (int) $takes->max('take_no') + 1,
                'status' => RecordingStatus::RECORDING,
                'mime_type' => $mime,
                'disk' => (string) config('exam.recordings.disk'),
            ]);

            return ['recording' => $recording, 'replayed' => false];
        }, 3);

        if (isset($outcome['closed'])) {
            throw $this->state->closedProblem($outcome['closed']);
        }

        return $outcome;
    }

    /** @return array{timeslice_ms: int, segment_max_bytes: int, max_segments: int, max_duration_ms: int, max_total_bytes: int} */
    public function uploadLimits(Question $question): array
    {
        $question->loadMissing('group');

        return [
            'timeslice_ms' => (int) config('exam.recordings.timeslice_ms'),
            'segment_max_bytes' => $this->segmentMaxBytes(),
            'max_segments' => (int) config('exam.recordings.max_segments'),
            'max_duration_ms' => SpeakingConfig::timing($question, $question->group->question_type)['max_duration_ms'],
            'max_total_bytes' => (int) config('exam.recordings.max_total_bytes'),
        ];
    }

    /** The configured segment size, never above what PHP accepts for one request. */
    public function segmentMaxBytes(): int
    {
        $php = min($this->iniBytes('upload_max_filesize') ?: PHP_INT_MAX, $this->iniBytes('post_max_size') ?: PHP_INT_MAX);

        return (int) min((int) config('exam.recordings.segment_max_bytes'), $php);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Segments
    // ---------------------------------------------------------------------------------------------------------

    /** @return array{recording: SpeakingRecording, replayed: bool} */
    public function putSegment(SpeakingRecording $recording, int $seq, string $contentType, string $body, ?string $claimedSha): array
    {
        if ($seq < 0 || $seq >= (int) config('exam.recordings.max_segments')) {
            throw new ApiProblemException(422, 'The segment number is out of range.', 'segment_out_of_range');
        }
        $length = strlen($body);
        if ($length === 0) {
            throw new ApiProblemException(422, 'The segment is empty.', 'segment_empty');
        }
        if ($length > $this->segmentMaxBytes()) {
            throw new ApiProblemException(413, 'The segment is larger than the allowed size.', 'segment_too_large');
        }
        $base = $this->baseMime($contentType);
        if (! in_array($base, self::MIMES, true)) {
            throw new ApiProblemException(415, 'Audio must be audio/webm, audio/ogg or audio/mp4.', 'unsupported_media_type');
        }
        $sha = hash('sha256', $body);
        if ($claimedSha !== null && ! hash_equals($sha, strtolower($claimedSha))) {
            throw new ApiProblemException(422, 'The segment checksum does not match the body.', 'checksum_mismatch');
        }

        return DB::transaction(function () use ($recording, $seq, $base, $body, $length, $sha) {
            $r = SpeakingRecording::query()->whereKey($recording->id)->lockForUpdate()->firstOrFail();
            $this->assertWritable($r);
            if ($base !== $this->baseMime($r->mime_type)) {
                throw new ApiProblemException(415, 'The segment type differs from the type the recording was created with.', 'unsupported_media_type');
            }

            $existing = RecordingSegment::query()->where('speaking_recording_id', $r->id)->where('seq', $seq)->first();
            if ($existing !== null) {
                if (hash_equals((string) $existing->sha256, $sha)) {
                    return ['recording' => $r, 'replayed' => true];
                }
                throw ApiProblemException::conflict('segment_conflict', 'A different segment was already stored under this number.');
            }
            if ($seq === 0 && $this->sniff($body) !== $base) {
                throw new ApiProblemException(415, 'The first segment is not a valid audio container of the declared type.', 'invalid_audio');
            }
            $total = (int) RecordingSegment::query()->where('speaking_recording_id', $r->id)->sum('size_bytes');
            if ($total + $length > (int) config('exam.recordings.max_total_bytes')) {
                throw new ApiProblemException(413, 'The recording is larger than the allowed size.', 'recording_too_large');
            }

            $path = $this->segmentPath($r, $seq);
            if (! $this->fs($r)->put($path, $body)) {
                throw new ApiProblemException(503, 'The audio could not be stored. Try again.', 'storage_unavailable');
            }
            RecordingSegment::create([
                'speaking_recording_id' => $r->id, 'seq' => $seq, 'size_bytes' => $length, 'sha256' => $sha,
                'status' => RecordingSegmentStatus::RECEIVED, 'path' => $path, 'received_at' => now(),
            ]);
            $r->forceFill(['status' => RecordingStatus::UPLOADING, 'last_segment_at' => now(), 'failure_code' => null])->save();

            return ['recording' => $r, 'replayed' => false];
        }, 3);
    }

    // ---------------------------------------------------------------------------------------------------------
    // Finalize
    // ---------------------------------------------------------------------------------------------------------

    /**
     * @param  array{segment_count: int, total_bytes: int, duration_ms: int, sha256?: ?string}  $data
     * @return array{recording: SpeakingRecording, replayed: bool}
     */
    public function finalize(SpeakingRecording $recording, array $data): array
    {
        $outcome = DB::transaction(function () use ($recording, $data) {
            $r = SpeakingRecording::query()->whereKey($recording->id)->lockForUpdate()->firstOrFail();
            if ($r->status === RecordingStatus::COMPLETE) {
                return ['recording' => $r, 'replayed' => true];
            }
            if ($r->status === RecordingStatus::INTERRUPTED && ! $this->windowOpen($r)) {
                return ['recording' => $r, 'replayed' => true];
            }
            if (! in_array($r->status, [...self::OPEN, RecordingStatus::INTERRUPTED, RecordingStatus::FAILED], true)) {
                throw ApiProblemException::conflict('recording_closed', 'This recording can no longer change.');
            }
            if (! $this->windowOpen($r)) {
                // The attempt ended and the upload grace is over: keep what arrived (partial) and stop.
                $this->interrupt($r, 'upload_window_closed');

                return ['recording' => $r, 'replayed' => false];
            }

            $count = (int) $data['segment_count'];
            if ($count < 1 || $count > (int) config('exam.recordings.max_segments')) {
                throw new ApiProblemException(422, 'segment_count is out of range.', 'segment_count_mismatch');
            }
            $segments = RecordingSegment::query()->where('speaking_recording_id', $r->id)->orderBy('seq')->get();
            $seqs = $segments->pluck('seq')->all();
            if ($seqs !== [] && max($seqs) >= $count) {
                throw new ApiProblemException(422, 'Segments exist beyond segment_count.', 'segment_count_mismatch');
            }
            $missing = array_values(array_diff(range(0, $count - 1), $seqs));
            if ($missing !== []) {
                throw ApiProblemException::conflict('segments_missing', 'Some segments have not arrived.', ['missing' => array_slice($missing, 0, 100)]);
            }
            if ((int) $segments->sum('size_bytes') !== (int) $data['total_bytes']) {
                throw new ApiProblemException(422, 'total_bytes does not match the stored segments.', 'size_mismatch');
            }
            $this->assertDuration($r, (int) $data['duration_ms']);

            try {
                [$stream, $size, $sha, $head] = $this->assemble($r, $segments);
            } catch (\Throwable $e) {
                $r->forceFill(['status' => RecordingStatus::FAILED, 'failure_code' => 'assembly_failed'])->save();
                report($e); // carries no audio: only ids and filesystem messages

                return ['problem' => new ApiProblemException(503, 'The recording could not be assembled. Try again.', 'assembly_failed')];
            }
            if ($this->sniff($head) !== $this->baseMime($r->mime_type)) {
                fclose($stream);
                $r->forceFill(['status' => RecordingStatus::FAILED, 'failure_code' => 'invalid_audio'])->save();

                return ['problem' => new ApiProblemException(422, 'The assembled file is not a valid audio container of the declared type.', 'invalid_audio')];
            }
            if (($data['sha256'] ?? null) !== null && ! hash_equals($sha, strtolower((string) $data['sha256']))) {
                fclose($stream);
                throw new ApiProblemException(422, 'The recording checksum does not match.', 'checksum_mismatch');
            }

            $path = $this->finalPath($r);
            rewind($stream);
            $written = $this->fs($r)->writeStream($path, $stream);
            fclose($stream);
            if (! $written) {
                $r->forceFill(['status' => RecordingStatus::FAILED, 'failure_code' => 'storage_error'])->save();

                return ['problem' => new ApiProblemException(503, 'The audio could not be stored. Try again.', 'storage_unavailable')];
            }

            foreach ($segments as $segment) {
                $this->fs($r)->delete($segment->path);
            }
            RecordingSegment::query()->where('speaking_recording_id', $r->id)->update(['status' => RecordingSegmentStatus::ASSEMBLED->value, 'path' => null]);
            $r->forceFill([
                'status' => RecordingStatus::COMPLETE, 'path' => $path, 'size_bytes' => $size, 'sha256' => $sha,
                'duration_ms' => (int) $data['duration_ms'], 'segment_count' => $count, 'finalized_at' => now(), 'failure_code' => null,
            ])->save();
            // A finished take counts the attempt toward the monthly quota (guarded UPDATE: counted_at is set once).
            ExamAttempt::query()->whereKey($r->exam_attempt_id)->where('status', AttemptStatus::IN_PROGRESS->value)->whereNull('counted_at')->update(['counted_at' => now()]);

            return ['recording' => $r, 'replayed' => false];
        }, 3);

        if (isset($outcome['problem'])) {
            throw $outcome['problem'];
        }

        return $outcome;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Discard and delete
    // ---------------------------------------------------------------------------------------------------------

    /** Before the lock only, and only when the mode allows a re-record. Idempotent. */
    public function discard(SpeakingRecording $recording): SpeakingRecording
    {
        return DB::transaction(function () use ($recording) {
            $attempt = $this->state->lock($recording->attempt);
            $r = SpeakingRecording::query()->whereKey($recording->id)->lockForUpdate()->firstOrFail();
            if (in_array($r->status, [RecordingStatus::DISCARDED, RecordingStatus::DELETED], true)) {
                return $r;
            }
            if ($r->locked_at !== null || $attempt->status !== AttemptStatus::IN_PROGRESS) {
                throw ApiProblemException::conflict('recording_locked', 'This recording is locked and can no longer be discarded.');
            }
            if (SpeakingConfig::mode($attempt->mode)['max_takes'] <= 1) {
                throw ApiProblemException::conflict('discard_not_allowed', 'Re-recording is not allowed in this mode.');
            }
            $this->removeAudio($r, $r->status === RecordingStatus::COMPLETE ? RecordingStatus::DELETED : RecordingStatus::DISCARDED, RecordingDeleteReason::DISCARD);

            return $r;
        }, 3);
    }

    /** User-requested deletion of the audio of a locked recording (metadata and scores stay). Audited. Idempotent. */
    public function deleteByUser(SpeakingRecording $recording, User $user, Request $request): SpeakingRecording
    {
        return DB::transaction(function () use ($recording, $user, $request) {
            $r = SpeakingRecording::query()->whereKey($recording->id)->lockForUpdate()->firstOrFail();
            if (in_array($r->status, [RecordingStatus::DELETED, RecordingStatus::DISCARDED], true)) {
                return $r;
            }
            if ($r->locked_at === null) {
                throw ApiProblemException::conflict('recording_not_locked', 'The attempt is still running. Discard the take instead.');
            }
            $this->removeAudio($r, RecordingStatus::DELETED, RecordingDeleteReason::USER);
            AuditLogger::recordFor('recording.deleted_by_user', $r, $user, ['reason' => RecordingDeleteReason::USER->value], [], $request, true);

            return $r;
        }, 3);
    }

    /** Admin purge: removes the audio of any live recording. Audited (strict: no purge without its audit row). */
    public function purgeByAdmin(SpeakingRecording $recording, User $admin, Request $request): SpeakingRecording
    {
        return DB::transaction(function () use ($recording, $admin, $request) {
            $r = SpeakingRecording::query()->whereKey($recording->id)->lockForUpdate()->firstOrFail();
            if ($r->status === RecordingStatus::DELETED) {
                return $r;
            }
            $this->removeAudio($r, RecordingStatus::DELETED, RecordingDeleteReason::ADMIN);
            AuditLogger::recordFor('recording.purged', $r, $admin, ['reason' => RecordingDeleteReason::ADMIN->value], [], $request, true);

            return $r;
        }, 3);
    }

    /**
     * Removes segment and assembled files (a missing file is tolerated), keeps the row and its metadata. DELETED is
     * reached through DISCARDED when the state table has no direct edge. Call under the recording row lock.
     */
    public function removeAudio(SpeakingRecording $r, RecordingStatus $to, RecordingDeleteReason $reason): void
    {
        $fs = $this->fs($r);
        foreach (RecordingSegment::query()->where('speaking_recording_id', $r->id)->whereNotNull('path')->get() as $segment) {
            $fs->delete($segment->path);
        }
        RecordingSegment::query()->where('speaking_recording_id', $r->id)->update(['path' => null]);
        if ($r->path !== null) {
            $fs->delete($r->path);
        }
        if ($to === RecordingStatus::DELETED && ! $r->status->canTransitionTo($to) && $r->status->canTransitionTo(RecordingStatus::DISCARDED)) {
            $r->status = RecordingStatus::DISCARDED;
        }
        $r->forceFill([
            'status' => $r->status->canTransitionTo($to) ? $to : $r->status,
            'path' => null, 'deleted_at' => now(), 'deleted_reason' => $reason,
        ])->save();
    }

    // ---------------------------------------------------------------------------------------------------------
    // Playback
    // ---------------------------------------------------------------------------------------------------------

    /**
     * Short-lived signed stream URL. The caller has already authorized (owner with playback allowed, or admin).
     *
     * @return array{url: string, expires_at: string, mime_type: string, duration_ms: ?int}
     */
    public function grantPlayback(SpeakingRecording $r, bool $admin): array
    {
        if (! $this->playable($r, $admin)) {
            throw ApiProblemException::conflict('recording_not_ready', 'This recording has no audio to play.');
        }
        $expires = now()->addSeconds((int) config('exam.recordings.playback_ttl_seconds'));

        return [
            'url' => URL::temporarySignedRoute('api.recordings.stream', $expires, ['id' => $r->public_id], absolute: false),
            'expires_at' => $expires->toIso8601String(),
            'mime_type' => $this->baseMime($r->mime_type),
            'duration_ms' => $r->duration_ms,
        ];
    }

    /** Route middleware `signed:relative` authorizes the request; deletion after the grant still wins. */
    public function stream(string $publicId): Response
    {
        $r = SpeakingRecording::query()->where('public_id', $publicId)->firstOrFail();
        abort_unless($this->playable($r, true), 404);
        $fs = $this->fs($r);
        abort_unless($fs->exists($r->path), 404);

        $mime = $this->baseMime($r->mime_type);
        $headers = ['Content-Type' => $mime, 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'no-store, private'];
        $name = 'recording-'.$r->public_id.'.'.self::EXTENSIONS[$mime];
        if (config("filesystems.disks.{$r->disk}.driver") === 'local') {
            $response = new BinaryFileResponse($fs->path($r->path), 200, $headers, false, 'inline'); // Range handled by Symfony
            $response->setContentDisposition('inline', $name);
            $response->headers->set('Cache-Control', 'no-store, private');

            return $response;
        }

        return $fs->response($r->path, $name, $headers); // no Range support on remote disks
    }

    public function playable(SpeakingRecording $r, bool $admin): bool
    {
        $audio = $r->path !== null && $r->deleted_at === null;

        return $audio && ($r->status === RecordingStatus::COMPLETE || ($admin && $r->status === RecordingStatus::INTERRUPTED));
    }

    // ---------------------------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------------------------

    /** @return Collection<int, SpeakingRecording> */
    public function listFor(ExamAttempt $attempt): Collection
    {
        return SpeakingRecording::query()->forAttempt($attempt)->with(['question', 'segments'])->orderBy('id')->get();
    }

    /** Student view of a take; `can_play` follows the attempt mode. @return array<string, mixed> */
    public function present(SpeakingRecording $r, ExamAttempt $attempt): array
    {
        $r->loadMissing(['question', 'segments']);
        $seqs = $r->segments->pluck('seq')->map(fn ($s) => (int) $s)->sort()->values()->all();

        return [
            'id' => $r->public_id,
            'question_id' => $r->question->public_id,
            'take_no' => $r->take_no,
            'status' => $r->status->value,
            'mime_type' => $r->mime_type,
            'duration_ms' => $r->duration_ms,
            'size_bytes' => $r->size_bytes,
            'segment_count' => $r->segment_count,
            'received_seqs' => $this->ranges($seqs),
            'next_seq' => $this->nextSeq($seqs),
            'locked' => $r->locked_at !== null,
            'upload_deadline_at' => $r->locked_at?->copy()->addSeconds((int) config('exam.recordings.upload_grace_seconds'))->toIso8601String(),
            'can_play' => SpeakingConfig::mode($attempt->mode)['playback_allowed'] && $this->playable($r, false),
            'created_at' => $r->created_at?->toIso8601String(),
            'finalized_at' => $r->finalized_at?->toIso8601String(),
        ];
    }

    /**
     * Student result: one entry per spoken question (empty when the attempt has no recordings). `estimate` is always
     * null: AI evaluation of audio is deferred. `incomplete` = the evaluated take never finished uploading.
     *
     * @return list<array<string, mixed>>
     */
    public function tasks(ExamAttempt $attempt): array
    {
        $types = array_map(fn (QuestionType $t) => $t->value, array_filter(QuestionType::cases(), fn (QuestionType $t) => $t->family() === QuestionType::FAMILY_SPEAKING));
        $answers = AttemptAnswer::query()->where('exam_attempt_id', $attempt->id)->whereNotNull('answer')
            ->whereHas('question.group', fn ($q) => $q->whereIn('question_type', $types))->with('question.group')->orderBy('id')->get();
        if ($answers->isEmpty()) {
            return [];
        }
        $takes = SpeakingRecording::query()->forAttempt($attempt)->orderBy('id')->get()->groupBy('question_id');
        $records = ScoringRecord::query()->where('exam_attempt_id', $attempt->id)->where('skill', Skill::SPEAKING->value)->whereNotNull('attempt_answer_id')
            ->where('status', '!=', ScoringStatus::SUPERSEDED->value)->with('examinerFeedback')->orderBy('id')->get()->groupBy('attempt_answer_id');
        $playback = SpeakingConfig::mode($attempt->mode)['playback_allowed'];

        return $answers->map(function (AttemptAnswer $a) use ($takes, $records, $playback) {
            $mine = $takes->get($a->question_id, collect());
            $take = $mine->where('status', RecordingStatus::COMPLETE)->last() ?? $mine->filter(fn ($t) => $t->path !== null)->last() ?? $mine->last();
            $verified = $records->get($a->id, collect())->where('source', ScoringSource::EXAMINER)->where('status', ScoringStatus::VERIFIED)->last();
            $type = $a->question->group->question_type;

            return [
                'question_id' => $a->question->public_id,
                'question_type' => $type->value,
                'part' => SpeakingConfig::part($type),
                'prompt' => $a->question->payload['prompt'] ?? null,
                'takes' => $mine->count(),
                'recording' => $take === null ? null : [
                    'id' => $take->public_id, 'take_no' => $take->take_no, 'status' => $take->status->value,
                    'duration_ms' => $take->duration_ms, 'can_play' => $playback && $this->playable($take, false),
                ],
                'incomplete' => $take === null || $take->status !== RecordingStatus::COMPLETE,
                'status' => $verified !== null ? 'VERIFIED' : 'PENDING',
                'estimate' => null,
                'verified' => $verified === null ? null : [
                    'label' => 'VERIFIED',
                    'band' => $verified->band !== null ? (float) $verified->band : null,
                    'criteria' => $verified->criteria,
                    'comment' => $verified->examinerFeedback->last()?->comment,
                    'evaluated_at' => $verified->evaluated_at?->toIso8601String(),
                ],
            ];
        })->values()->all();
    }

    /** Resume point: the first seq that has not arrived. @param list<int> $seqs sorted */
    private function nextSeq(array $seqs): int
    {
        $next = 0;
        foreach ($seqs as $s) {
            if ($s === $next) {
                $next++;
            } elseif ($s > $next) {
                break;
            }
        }

        return $next;
    }

    /** @param list<int> $seqs sorted @return list<array{0: int, 1: int}> */
    private function ranges(array $seqs): array
    {
        $out = [];
        foreach ($seqs as $s) {
            if ($out !== [] && $out[count($out) - 1][1] === $s - 1) {
                $out[count($out) - 1][1] = $s;
            } else {
                $out[] = [$s, $s];
            }
        }

        return $out;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------------------------------------------

    /** Keeps what arrived: marks INTERRUPTED and assembles the contiguous prefix so an examiner can still listen. */
    public function interrupt(SpeakingRecording $r, string $code): void
    {
        if (! $r->status->canTransitionTo(RecordingStatus::INTERRUPTED)) {
            return;
        }
        $r->forceFill(['status' => RecordingStatus::INTERRUPTED, 'failure_code' => $code])->save();

        $segments = RecordingSegment::query()->where('speaking_recording_id', $r->id)->orderBy('seq')->get();
        $prefix = [];
        foreach ($segments as $i => $segment) {
            if ($segment->seq !== $i || $segment->path === null) {
                break;
            }
            $prefix[] = $segment;
        }
        if ($prefix === []) {
            return;
        }
        try {
            [$stream, $size, $sha, $head] = $this->assemble($r, $prefix);
            if ($this->sniff($head) === $this->baseMime($r->mime_type)) {
                rewind($stream);
                $path = $this->finalPath($r);
                if ($this->fs($r)->writeStream($path, $stream)) {
                    $r->forceFill(['path' => $path, 'size_bytes' => $size, 'sha256' => $sha, 'segment_count' => count($prefix)])->save();
                }
            }
            fclose($stream);
        } catch (\Throwable $e) {
            report($e); // the partial file is best effort
        }
    }

    /** A take can still be written: its attempt runs, or it was locked less than the upload grace ago. */
    private function windowOpen(SpeakingRecording $r): bool
    {
        if ($r->locked_at !== null) {
            return now()->lte($r->locked_at->copy()->addSeconds((int) config('exam.recordings.upload_grace_seconds')));
        }

        return ExamAttempt::query()->whereKey($r->exam_attempt_id)->value('status') === AttemptStatus::IN_PROGRESS;
    }

    /** @throws ApiProblemException 409 recording_closed / attempt_closed / upload_window_closed */
    private function assertWritable(SpeakingRecording $r): void
    {
        if (! in_array($r->status, [...self::OPEN, RecordingStatus::INTERRUPTED], true)) {
            throw ApiProblemException::conflict('recording_closed', 'This recording can no longer change.');
        }
        if ($r->locked_at !== null) {
            if (! $this->windowOpen($r)) {
                throw ApiProblemException::conflict('upload_window_closed', 'The upload window of this recording has closed.');
            }

            return;
        }
        $status = ExamAttempt::query()->whereKey($r->exam_attempt_id)->value('status');
        if ($status !== AttemptStatus::IN_PROGRESS) {
            throw $this->state->closedProblem($status);
        }
    }

    private function assertDuration(SpeakingRecording $r, int $durationMs): void
    {
        $question = $r->question()->with('group')->first();
        $max = SpeakingConfig::timing($question, $question->group->question_type)['max_duration_ms'];
        if ($durationMs < 1 || $durationMs > $max) {
            throw new ApiProblemException(422, 'The recording is longer than allowed for this question.', 'duration_exceeded');
        }
        $others = (int) SpeakingRecording::query()->forAttempt($r->exam_attempt_id)->where('status', RecordingStatus::COMPLETE->value)
            ->whereNull('deleted_at')->where('id', '!=', $r->id)->sum('duration_ms');
        if ($others + $durationMs > (int) config('exam.recordings.max_attempt_duration_ms')) {
            throw new ApiProblemException(422, 'The attempt has reached its total recording time.', 'attempt_audio_limit');
        }
    }

    /** Forward-only navigation (FULL_MOCK): every earlier Speaking question needs a take first (409 out_of_order). */
    private function assertOrder(ExamAttempt $locked, Question $question): void
    {
        if (($locked->config_snapshot['navigation']['order'] ?? 'free') !== 'forward_only') {
            return;
        }
        $earlier = [];
        foreach ($this->speakingQuestions($locked) as $q) {
            if ($q->id === $question->id) {
                break;
            }
            $earlier[] = $q->id;
        }
        $done = SpeakingRecording::query()->forAttempt($locked)->whereIn('question_id', $earlier)
            ->where('status', '!=', RecordingStatus::DISCARDED->value)->distinct()->pluck('question_id')->all();
        if (array_diff($earlier, $done) !== []) {
            throw ApiProblemException::conflict('out_of_order', 'Answer the previous questions first.');
        }
    }

    /** @return Collection<int, Question> Speaking questions of the attempt's version in exam order, groups loaded */
    public function speakingQuestions(ExamAttempt $attempt): Collection
    {
        $types = array_map(fn (QuestionType $t) => $t->value, array_filter(QuestionType::cases(), fn (QuestionType $t) => $t->family() === QuestionType::FAMILY_SPEAKING));

        return Question::query()->select('questions.*')
            ->join('question_groups', 'question_groups.id', '=', 'questions.question_group_id')
            ->join('exam_items', 'exam_items.question_group_id', '=', 'questions.question_group_id')
            ->join('exam_parts', 'exam_parts.id', '=', 'exam_items.exam_part_id')
            ->join('exam_sections', 'exam_sections.id', '=', 'exam_parts.exam_section_id')
            ->where('exam_sections.exam_version_id', $attempt->exam_version_id)->whereIn('question_groups.question_type', $types)
            ->orderBy('exam_sections.position')->orderBy('exam_parts.position')->orderBy('exam_items.position')->orderBy('questions.position')
            ->with('group')->get();
    }

    /**
     * Stream-copies the segments into a temp stream, hashing on the way.
     *
     * @param  iterable<RecordingSegment>  $segments
     * @return array{0: resource, 1: int, 2: string, 3: string} stream, size, sha256, first 16 bytes
     */
    private function assemble(SpeakingRecording $r, iterable $segments): array
    {
        $fs = $this->fs($r);
        $out = fopen('php://temp/maxmemory:2097152', 'w+b');
        $hash = hash_init('sha256');
        $size = 0;
        $head = '';
        foreach ($segments as $segment) {
            $in = $fs->readStream($segment->path);
            if (! is_resource($in)) {
                fclose($out);
                throw new \RuntimeException('A stored segment could not be read.');
            }
            while (! feof($in)) {
                $chunk = fread($in, 65536);
                if ($chunk === false || $chunk === '') {
                    break;
                }
                $head = strlen($head) < 16 ? substr($head.$chunk, 0, 16) : $head;
                hash_update($hash, $chunk);
                fwrite($out, $chunk);
                $size += strlen($chunk);
            }
            fclose($in);
        }

        return [$out, $size, hash_final($hash), $head];
    }

    /** Container type from magic bytes: EBML (WebM), `OggS`, `ftyp` box (MP4); null when unknown. */
    public function sniff(string $head): ?string
    {
        return match (true) {
            str_starts_with($head, "\x1A\x45\xDF\xA3") => 'audio/webm',
            str_starts_with($head, 'OggS') => 'audio/ogg',
            strlen($head) >= 8 && substr($head, 4, 4) === 'ftyp' => 'audio/mp4',
            default => null,
        };
    }

    public function baseMime(string $mime): string
    {
        return strtolower(trim(explode(';', $mime)[0]));
    }

    private function fs(SpeakingRecording $r): Filesystem
    {
        return Storage::disk($r->disk);
    }

    /** Server-generated keys only: `{yyyy}/{mm}/{attempt}/{recording}...` (never client input). */
    private function basePath(SpeakingRecording $r): string
    {
        $r->loadMissing('attempt');
        $at = $r->created_at ?? now();

        return $at->format('Y/m').'/'.$r->attempt->public_id.'/'.$r->public_id;
    }

    private function segmentPath(SpeakingRecording $r, int $seq): string
    {
        return $this->basePath($r).'/seg-'.$seq;
    }

    private function finalPath(SpeakingRecording $r): string
    {
        return $this->basePath($r).'.'.self::EXTENSIONS[$this->baseMime($r->mime_type)];
    }

    private function iniBytes(string $key): int
    {
        $v = trim((string) ini_get($key));
        if ($v === '' || $v === '0' || $v === '-1') {
            return 0;
        }
        $n = (int) $v;

        return match (strtolower(substr($v, -1))) {
            'g' => $n * 1024 ** 3,
            'm' => $n * 1024 ** 2,
            'k' => $n * 1024,
            default => $n,
        };
    }
}
