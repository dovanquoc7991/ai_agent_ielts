<?php

namespace App\Services\Speaking;

use App\Enums\AttemptStatus;
use App\Enums\RecordingDeleteReason;
use App\Enums\RecordingStatus;
use App\Models\RecordingSegment;
use App\Models\SpeakingRecording;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Scheduler entries `recordings:purge` and `recordings:sweep` (SPEAKING_RECORDING_ARCHITECTURE sections 7, 10). Every
 * row is handled in its own transaction under the row lock and re-checked there, so a run racing a request or another
 * run is harmless. A failing row is reported (ids only, never audio) and the run continues.
 */
class RecordingMaintenance
{
    public function __construct(private readonly RecordingService $recordings) {}

    /**
     * Retention: removes the audio of live recordings whose `retain_until` has passed; metadata and scores stay.
     * Not audited per row (a bulk system job): the count is reported to the console and the row keeps `deleted_reason`.
     *
     * @return array{purged: int, failed: int}
     */
    public function purge(): array
    {
        $out = ['purged' => 0, 'failed' => 0];
        SpeakingRecording::query()->expiredRetention()->orderBy('id')->chunkById((int) config('exam.recordings.purge_batch', 200), function ($rows) use (&$out) {
            foreach ($rows as $row) {
                $this->isolated($out, 'purged', function () use ($row) {
                    return DB::transaction(function () use ($row) {
                        $r = SpeakingRecording::query()->whereKey($row->id)->lockForUpdate()->first();
                        if ($r === null || $r->deleted_at !== null || $r->retain_until === null || $r->retain_until->isFuture()) {
                            return false;
                        }
                        $this->recordings->removeAudio($r, RecordingStatus::DELETED, RecordingDeleteReason::RETENTION);

                        return true;
                    });
                });
            }
        });

        return $out;
    }

    /**
     * 1. Open takes idle for `stale_after_hours`, or whose upload grace after the lock is over, become INTERRUPTED
     *    (the contiguous prefix that arrived is assembled so it can still be heard).
     * 2. Takes of attempts that ended without a lock (abandoned) get `locked_at` and `retain_until`.
     * 3. Leftover segment files of discarded/deleted/interrupted/failed takes older than `orphan_after_hours` are removed.
     *
     * @return array{interrupted: int, locked: int, orphans: int, failed: int}
     */
    public function sweep(): array
    {
        $out = ['interrupted' => 0, 'locked' => 0, 'orphans' => 0, 'failed' => 0];
        $open = [RecordingStatus::RECORDING->value, RecordingStatus::UPLOADING->value];
        $batch = (int) config('exam.recordings.purge_batch', 200);
        $staleBefore = now()->subHours((int) config('exam.recordings.stale_after_hours'));
        $graceBefore = now()->subSeconds((int) config('exam.recordings.upload_grace_seconds'));

        SpeakingRecording::query()->whereIn('status', $open)
            ->where(fn ($q) => $q->whereRaw('COALESCE(last_segment_at, created_at) < ?', [$staleBefore])->orWhere('locked_at', '<', $graceBefore))
            ->orderBy('id')->chunkById($batch, function ($rows) use (&$out, $open) {
                foreach ($rows as $row) {
                    $this->isolated($out, 'interrupted', fn () => DB::transaction(function () use ($row, $open) {
                        $r = SpeakingRecording::query()->whereKey($row->id)->lockForUpdate()->first();
                        if ($r === null || ! in_array($r->status->value, $open, true)) {
                            return false;
                        }
                        $this->recordings->interrupt($r, 'stale');

                        return true;
                    }));
                }
            });

        $closed = array_map(fn (AttemptStatus $s) => $s->value, array_filter(AttemptStatus::cases(), fn (AttemptStatus $s) => $s !== AttemptStatus::IN_PROGRESS));
        SpeakingRecording::query()->whereNull('locked_at')->whereNull('deleted_at')
            ->whereHas('attempt', fn ($q) => $q->whereIn('status', $closed))->orderBy('id')
            ->chunkById($batch, function ($rows) use (&$out) {
                foreach ($rows as $row) {
                    $this->isolated($out, 'locked', function () use ($row) {
                        $now = now();

                        return SpeakingRecording::query()->whereKey($row->id)->whereNull('locked_at')->update([
                            'locked_at' => $now, 'retain_until' => $now->copy()->addMonths((int) config('exam.recordings.retention_months')),
                        ]) === 1;
                    });
                }
            });

        $orphanBefore = now()->subHours((int) config('exam.recordings.orphan_after_hours'));
        $dead = [RecordingStatus::DISCARDED->value, RecordingStatus::DELETED->value, RecordingStatus::INTERRUPTED->value, RecordingStatus::FAILED->value];
        RecordingSegment::query()->whereNotNull('path')
            ->whereHas('recording', fn ($q) => $q->whereIn('status', $dead)->where('updated_at', '<', $orphanBefore))
            ->with('recording:id,disk')->orderBy('id')->chunkById($batch, function ($rows) use (&$out) {
                foreach ($rows as $segment) {
                    $this->isolated($out, 'orphans', function () use ($segment) {
                        Storage::disk($segment->recording->disk)->delete($segment->path);
                        $segment->forceFill(['path' => null])->save();

                        return true;
                    });
                }
            });

        return $out;
    }

    /** @param array<string, int> $out */
    private function isolated(array &$out, string $counter, \Closure $work): void
    {
        try {
            if ($work()) {
                $out[$counter]++;
            }
        } catch (\Throwable $e) {
            $out['failed']++;
            report($e);
        }
    }
}
