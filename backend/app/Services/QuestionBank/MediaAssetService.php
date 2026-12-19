<?php

namespace App\Services\QuestionBank;

use App\Enums\MediaKind;
use App\Enums\MediaStatus;
use App\Exceptions\ApiProblemException;
use App\Models\ExamSection;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\QuestionGroup;
use App\Models\User;
use App\Support\AuditLogger;
use App\Support\ImageSanitizer;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Exam media (QB-09, QB-10). Bytes live on the private filesystem disk `config('exam.media_disk')` under a generated
 * name; the client file name is display metadata only. The type is detected from the file CONTENT. Audio is stored as
 * uploaded (no transcoding, no ffmpeg): duration is optional admin-provided metadata and stays null otherwise.
 */
class MediaAssetService
{
    /** Sniffed MIME => [stored MIME, extension]. */
    private const AUDIO_TYPES = [
        'audio/mpeg' => ['audio/mpeg', 'mp3'],
        'audio/mp4' => ['audio/mp4', 'm4a'],
        'audio/x-m4a' => ['audio/mp4', 'm4a'],
    ];

    private const MIN_DIMENSION = 16;

    private const MAX_DIMENSION = 4096;

    public function __construct(private readonly ImageSanitizer $images) {}

    public static function disk(): string
    {
        $disk = (string) config('exam.media_disk');
        if ($disk === '' || $disk === 'public' || config("filesystems.disks.$disk.visibility") === 'public') {
            throw new \LogicException('exam.media_disk must be a private disk (never public).');
        }

        return $disk;
    }

    public static function maxKb(MediaKind $kind): int
    {
        return (int) config($kind === MediaKind::AUDIO ? 'exam.media_max_audio_kb' : 'exam.media_max_image_kb');
    }

    /**
     * @param  array{source?: ?string, confirm_original?: bool, alt_text?: ?array, duration_ms?: ?int}  $meta
     */
    public function upload(User $actor, UploadedFile $file, MediaKind $kind, array $meta = [], ?Request $request = null): MediaAsset
    {
        $max = self::maxKb($kind);
        if (! $file->isValid()) {
            throw ValidationException::withMessages(['file' => ['The upload failed or exceeds the server limit (PHP upload_max_filesize is '.ini_get('upload_max_filesize').', post_max_size '.ini_get('post_max_size').').']]);
        }
        $size = $file->getSize();
        if ($size === false || $size < 1 || $size > $max * 1024) {
            throw ValidationException::withMessages(['file' => ["The file must be between 1 byte and {$max} KB for {$kind->value}."]]);
        }

        $dir = 'exam-media/'.strtolower($kind->value).'/'.now()->format('Y/m');
        if ($kind === MediaKind::AUDIO) {
            [$mime, $ext, $sha, $width, $height, $stored] = $this->audioFacts($file, $dir);
        } else {
            [$mime, $ext, $sha, $width, $height, $stored] = $this->imageFacts($file, $dir, $max);
        }

        $path = $stored['path'];
        $disk = Storage::disk(self::disk());
        try {
            $disk->put($path, $stored['bytes'] ?? fopen($file->getRealPath(), 'rb'), 'private');

            return DB::transaction(function () use ($actor, $file, $kind, $meta, $request, $path, $mime, $sha, $width, $height, $size, $stored) {
                $confirm = ! empty($meta['confirm_original']);
                $asset = MediaAsset::create([
                    'kind' => $kind->value, 'disk' => self::disk(), 'path' => $path, 'mime_type' => $mime,
                    'size_bytes' => $stored['size'] ?? $size, 'duration_ms' => $meta['duration_ms'] ?? null,
                    'width' => $width, 'height' => $height, 'sha256' => $sha,
                    'original_name' => $this->displayName($file->getClientOriginalName()),
                    'alt_text' => $this->altText($meta['alt_text'] ?? null),
                    'status' => MediaStatus::READY->value,
                    'source' => $this->plainOrNull($meta['source'] ?? null),
                    'original_content_confirmed_at' => $confirm ? now() : null,
                    'original_content_confirmed_by' => $confirm ? $actor->id : null,
                    'uploaded_by' => $actor->id,
                ]);
                AuditLogger::recordFor('media.uploaded', $asset, $actor, $this->snap($asset), request: $request);

                return $asset;
            });
        } catch (\Throwable $e) {
            $disk->delete($path); // never leave an orphan file behind a failed insert
            throw $e;
        }
    }

    /** Metadata only: the bytes of an asset never change (replace = upload a new asset). */
    public function update(MediaAsset $asset, array $data, User $actor, ?Request $request = null): MediaAsset
    {
        return DB::transaction(function () use ($asset, $data, $actor, $request) {
            $row = MediaAsset::query()->lockForUpdate()->findOrFail($asset->id);
            $before = $this->snap($row);
            if (array_key_exists('source', $data)) {
                $row->source = $this->plainOrNull($data['source']);
            }
            if (array_key_exists('alt_text', $data)) {
                $row->alt_text = $this->altText($data['alt_text']);
            }
            $withdraws = array_key_exists('confirm_original', $data) && ! filter_var($data['confirm_original'], FILTER_VALIDATE_BOOLEAN)
                && $row->original_content_confirmed_at !== null;
            if (($row->isDirty(['source', 'alt_text']) || $withdraws) && $this->isReferencedByFrozen($row)) {
                throw ApiProblemException::conflict('media_frozen', 'This media asset is used by a published exam version. Its source, alt text and original-content confirmation can no longer change. Upload a new asset and use it in a new revision instead.');
            }
            if (array_key_exists('confirm_original', $data)) {
                $confirm = filter_var($data['confirm_original'], FILTER_VALIDATE_BOOLEAN);
                $row->original_content_confirmed_at = $confirm ? ($row->original_content_confirmed_at ?? now()) : null;
                $row->original_content_confirmed_by = $confirm ? ($row->original_content_confirmed_by ?? $actor->id) : null;
            }
            if ($row->isDirty()) {
                $row->save();
                AuditLogger::recordFor('media.updated', $row, $actor, $this->snap($row), $before, $request);
            }

            return $row;
        });
    }

    public function delete(MediaAsset $asset, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($asset, $actor, $request) {
            $row = MediaAsset::query()->lockForUpdate()->findOrFail($asset->id);
            if ($this->isReferenced($row)) {
                throw ApiProblemException::conflict('media_in_use', 'This media asset is used by a passage or question group and cannot be deleted. Remove it from that content first.');
            }
            $before = $this->snap($row);
            $row->delete();
            AuditLogger::recordFor('media.deleted', $row, $actor, [], $before, $request);
            DB::afterCommit(fn () => Storage::disk($row->disk)->delete($row->path)); // never delete bytes of a row that may roll back
        });
    }

    public function isReferenced(MediaAsset $asset): bool
    {
        return Passage::query()->where('audio_asset_id', $asset->id)->exists()
            || ExamSection::query()->where('config->audio->full_asset_id', $asset->public_id)->exists()
            || QuestionGroup::query()->where('payload->image_asset_id', $asset->public_id)->exists();
    }

    /** Referenced by a passage or group that a published exam version froze (copy-on-write: those rows never change). */
    private function isReferencedByFrozen(MediaAsset $asset): bool
    {
        return Passage::query()->where('audio_asset_id', $asset->id)->whereNotNull('frozen_at')->exists()
            || ExamSection::query()->where('config->audio->full_asset_id', $asset->public_id)->whereHas('version', fn ($q) => $q->where('status', '!=', 'DRAFT'))->exists()
            || QuestionGroup::query()->where('payload->image_asset_id', $asset->public_id)->whereNotNull('frozen_at')->exists();
    }

    /** True when the stored file is present on its disk (publish check). */
    public function fileExists(MediaAsset $asset): bool
    {
        return Storage::disk($asset->disk)->exists($asset->path);
    }

    /** Authorized streaming (the caller already enforced admin access). Local disks support HTTP Range. */
    public function stream(MediaAsset $asset): Response
    {
        $fs = Storage::disk($asset->disk);
        abort_unless($fs->exists($asset->path), 404);
        $headers = [
            'Content-Type' => $asset->mime_type,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'no-store, private',
        ];

        if (config("filesystems.disks.{$asset->disk}.driver") === 'local') {
            $response = new BinaryFileResponse($fs->path($asset->path), 200, $headers, false, 'inline');
            $response->headers->set('Cache-Control', 'no-store, private');

            return $response;
        }

        return $fs->response($asset->path, basename($asset->path), $headers); // no Range support on remote disks
    }

    // ---------------------------------------------------------------------------------------------------------

    /** @return array{0: string, 1: string, 2: string, 3: null, 4: null, 5: array<string, mixed>} */
    private function audioFacts(UploadedFile $file, string $dir): array
    {
        $sniffed = (new \finfo(FILEINFO_MIME_TYPE))->file($file->getRealPath()) ?: '';
        // libmagic reports many real .m4a files (brands mp42, isom) as video/mp4. Accept that only for a .m4a name AND
        // a container that really is audio-only; the extension alone never decides.
        if ($sniffed === 'video/mp4' && strtolower($file->getClientOriginalExtension()) === 'm4a' && $this->isAudioOnlyMp4($file->getRealPath())) {
            $sniffed = 'audio/mp4';
        }
        if (! isset(self::AUDIO_TYPES[$sniffed])) {
            throw ValidationException::withMessages(['file' => ['Audio must be an MP3 or M4A (AAC) file. The type is detected from the file content, not its name.']]);
        }
        [$mime, $ext] = self::AUDIO_TYPES[$sniffed];

        return [$mime, $ext, (string) hash_file('sha256', $file->getRealPath()), null, null, ['path' => $dir.'/'.Str::lower(Str::random(40)).'.'.$ext]];
    }

    /**
     * ISO base media file check without dependencies: the first box is `ftyp`, and the `moov` box declares a sound
     * track (`hdlr` handler `soun`) and no video track (`vide`). Boxes are walked by header, so large `mdat` boxes are
     * skipped, not read.
     */
    private function isAudioOnlyMp4(string $path): bool
    {
        $size = filesize($path);
        $handle = fopen($path, 'rb');
        if ($size === false || $handle === false) {
            return false;
        }
        try {
            for ($pos = 0; $pos + 8 <= $size;) {
                fseek($handle, $pos);
                $head = (string) fread($handle, 16);
                if (strlen($head) < 8) {
                    return false;
                }
                $len = unpack('N', substr($head, 0, 4))[1];
                $type = substr($head, 4, 4);
                $header = 8;
                if ($len === 1 && strlen($head) === 16) {
                    $len = unpack('J', substr($head, 8, 8))[1];
                    $header = 16;
                } elseif ($len === 0) {
                    $len = $size - $pos;
                }
                if ($len < $header || ($pos === 0 && $type !== 'ftyp')) {
                    return false;
                }
                if ($type === 'moov') {
                    if ($len > 8 * 1024 * 1024) {
                        return false;
                    }
                    fseek($handle, $pos + $header);
                    $moov = (string) fread($handle, $len - $header);

                    return preg_match('/hdlr.{8}soun/s', $moov) === 1 && preg_match('/hdlr.{8}vide/s', $moov) !== 1;
                }
                $pos += $len;
            }
        } finally {
            fclose($handle);
        }

        return false;
    }

    /** @return array{0: string, 1: string, 2: string, 3: int, 4: int, 5: array<string, mixed>} */
    private function imageFacts(UploadedFile $file, string $dir, int $maxKb): array
    {
        $clean = $this->images->sanitize($file, 'file', $maxKb, self::MIN_DIMENSION, self::MAX_DIMENSION);
        $info = getimagesizefromstring($clean['data']);
        $mime = $info['mime'] ?? 'application/octet-stream';

        return [$mime, $clean['ext'], hash('sha256', $clean['data']), (int) $info[0], (int) $info[1], [
            'path' => $dir.'/'.Str::lower(Str::random(40)).'.'.$clean['ext'], 'bytes' => $clean['data'], 'size' => strlen($clean['data']),
        ]];
    }

    private function displayName(string $name): ?string
    {
        $clean = trim(preg_replace('/[^\p{L}\p{N} ._-]/u', '', basename(str_replace('\\', '/', $name))) ?? '');

        return $clean === '' ? null : Str::limit($clean, 190, '');
    }

    private function plainOrNull(mixed $text): ?string
    {
        $clean = is_string($text) ? trim(strip_tags($text)) : '';

        return $clean === '' ? null : Str::limit($clean, 190, '');
    }

    /** @return array{en?: string, vi?: string}|null */
    private function altText(mixed $alt): ?array
    {
        if (! is_array($alt)) {
            return null;
        }
        $out = [];
        foreach (['en', 'vi'] as $locale) {
            $text = isset($alt[$locale]) && is_string($alt[$locale]) ? trim(strip_tags($alt[$locale])) : '';
            if ($text !== '') {
                $out[$locale] = Str::limit($text, 255, '');
            }
        }

        return $out === [] ? null : $out;
    }

    /** @return array<string, mixed> */
    private function snap(MediaAsset $a): array
    {
        return [
            'public_id' => $a->public_id, 'kind' => $a->kind->value, 'mime_type' => $a->mime_type, 'size_bytes' => $a->size_bytes,
            'source' => $a->source, 'original_content_confirmed' => $a->original_content_confirmed_at !== null,
        ];
    }
}
