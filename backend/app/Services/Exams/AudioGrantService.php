<?php

namespace App\Services\Exams;

use App\Enums\AttemptStatus;
use App\Enums\MediaKind;
use App\Enums\MediaStatus;
use App\Exceptions\ApiProblemException;
use App\Models\AttemptMediaPlay;
use App\Models\ExamAttempt;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\MediaAsset;
use Illuminate\Support\Facades\URL;

/**
 * Controlled media access for attempts (LI-02, LI-04, acceptance 1a). The client never sees a storage path: it asks
 * for ONE short-lived signed grant per play (not per HTTP Range request) and streams from that URL.
 *
 * Play-once: when the attempt's `audio.replay` is false the first grant inserts attempt_media_plays; the unique key
 * (attempt, media) makes first-play-wins atomic across tabs, and every later grant is refused. With `audio.replay`
 * true (a per-version override; every mode defaults to false) audio is granted every time. Images are always granted. This is policy at the grant, not
 * DRM: bytes reached through an issued URL can still be saved by the browser during its lifetime.
 *
 * Lost response: the play-once marker is written at the grant, not at the first fetch, so a grant whose response never
 * reached the browser cannot be re-issued (re-issuing only when nothing was fetched needs a fetched_at column; not
 * built). The student loses that audio in Part Test; a version that allows replay is unaffected.
 */
class AudioGrantService
{
    public function __construct(private readonly AttemptStateService $state) {}

    /**
     * @return array{url: string, expires_at: string, replay_allowed: bool, pausable: bool}
     *
     * @throws ApiProblemException 409 attempt_taken_over / attempt_expired / attempt_closed / audio_already_played (never a plan check: ADR-018)
     */
    public function grant(ExamAttempt $attempt, string $mediaPublicId, string $clientId): array
    {
        $asset = $this->assetOf($attempt, $mediaPublicId) ?? abort(404);

        $attempt = $this->state->expireIfDue($attempt);
        if ($attempt->status !== AttemptStatus::IN_PROGRESS) {
            throw $this->state->closedProblem($attempt->status);
        }
        $this->state->assertActiveClient($attempt, $clientId);

        $audio = (array) ($attempt->config_snapshot['audio'] ?? []);
        $replay = (bool) ($audio['replay'] ?? false);
        if ($asset->kind === MediaKind::AUDIO && ! $replay) {
            $now = now();
            $first = AttemptMediaPlay::query()->insertOrIgnore([
                'exam_attempt_id' => $attempt->id, 'media_asset_id' => $asset->id, 'created_at' => $now, 'updated_at' => $now,
            ]);
            if ($first === 0) {
                throw ApiProblemException::conflict('audio_already_played', 'This audio can only be played once in this mode and has already been played.');
            }
        }

        $expires = now()->addSeconds($this->lifetime($asset));

        return [
            'url' => URL::temporarySignedRoute('api.attempts.media.stream', $expires, ['id' => $attempt->public_id, 'mediaId' => $asset->public_id], absolute: false),
            'expires_at' => $expires->toIso8601String(),
            'replay_allowed' => $replay,
            'pausable' => (bool) ($audio['pausable'] ?? false),
        ];
    }

    /** The asset behind a signed stream URL; 404 once the attempt ended or when it is not the attempt's media. */
    public function streamable(string $attemptPublicId, string $mediaPublicId): MediaAsset
    {
        $attempt = ExamAttempt::query()->where('public_id', $attemptPublicId)->firstOrFail();
        abort_unless($attempt->status === AttemptStatus::IN_PROGRESS, 404);

        return $this->assetOf($attempt, $mediaPublicId) ?? abort(404);
    }

    /** Audio length + slack (60 s by default); images and audio of unknown length get the default (3600 s). */
    private function lifetime(MediaAsset $asset): int
    {
        $slack = (int) config('exam.attempt.media_grant_slack_seconds', 60);
        if ($asset->kind === MediaKind::AUDIO && $asset->duration_ms) {
            return (int) ceil($asset->duration_ms / 1000) + $slack;
        }

        return (int) config('exam.attempt.media_grant_default_seconds', 3600);
    }

    /**
     * READY media used by the attempt's version: audio of a part passage or of a group-level passage (both are
     * loaded by AttemptContentService), or a group's `payload.image_asset_id`.
     */
    private function assetOf(ExamAttempt $attempt, string $mediaPublicId): ?MediaAsset
    {
        $asset = MediaAsset::query()->where('public_id', $mediaPublicId)->where('status', MediaStatus::READY->value)->first();
        if ($asset === null) {
            return null;
        }
        $inVersion = fn ($q) => $q->where('exam_version_id', $attempt->exam_version_id);

        $used = $asset->kind === MediaKind::AUDIO
            ? ExamPart::query()->whereHas('section', $inVersion)->whereHas('passage', fn ($q) => $q->where('audio_asset_id', $asset->id))->exists()
                || ExamItem::query()->whereHas('part.section', $inVersion)
                    ->whereHas('group.passage', fn ($q) => $q->where('audio_asset_id', $asset->id))->exists()
                || ExamSection::query()->where('exam_version_id', $attempt->exam_version_id)->where('config->audio->full_asset_id', $asset->public_id)->exists()
            : ExamItem::query()->whereHas('part.section', $inVersion)
                ->whereHas('group', fn ($q) => $q->where('payload->image_asset_id', $asset->public_id))->exists();

        return $used ? $asset : null;
    }
}
