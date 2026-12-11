<?php

namespace App\Services\Vocabulary;

use App\Models\VocabDeck;
use App\Support\ImageSanitizer;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * Deck cover images: PNG/JPEG only, re-encoded by ImageSanitizer, stored on the private `local` disk as
 * deck-covers/{deckPublicId}/cover-{hex32}.{png|jpg}. A soft delete keeps the file; a hard delete and every
 * replace or removal delete it.
 */
class DeckCoverService
{
    private const MAX_KB = 2048;

    private const PATH_PATTERN = '#^deck-covers/[A-Za-z0-9]{26}/cover-[a-f0-9]{32}\.(png|jpg)\z#';

    /** Validation rules of the optional `cover` and `remove_cover` request fields. */
    public static function rules(): array
    {
        return [
            'cover' => ['sometimes', 'file', 'mimes:png,jpg,jpeg', 'max:'.self::MAX_KB, 'dimensions:min_width=64,min_height=64,max_width=2048,max_height=2048'],
            'remove_cover' => ['sometimes', 'boolean'],
        ];
    }

    public static function messages(): array
    {
        return [
            'cover.file' => 'The cover must be a valid file.',
            'cover.mimes' => 'The cover must be a PNG or JPEG image.',
            'cover.max' => 'The cover must be at most '.self::MAX_KB.' KB.',
            'cover.dimensions' => 'The cover must be between 64 and 2048 pixels on each side.',
            'remove_cover.boolean' => 'The remove_cover field must be true or false.',
        ];
    }

    /** Multipart booleans arrive as strings; accept "true"/"false" too. */
    public static function normalizeFlag(mixed $value): mixed
    {
        return match ($value) {
            'true' => true,
            'false' => false,
            default => $value,
        };
    }

    /** Validated, re-encoded image (throws a 422 on `cover`). Call before any database write. */
    public function clean(UploadedFile $image): array
    {
        return app(ImageSanitizer::class)->sanitize($image, 'cover', self::MAX_KB, 64, 2048);
    }

    /**
     * Inside the caller's transaction: locks the deck row, stores `$clean` (or removes the cover when `$remove`) and
     * saves `cover_path`. Files are not deleted here: after the commit the caller deletes `old` (see `finish`); when the
     * transaction fails it deletes `new`.
     *
     * @return array{new: ?string, old: ?string}
     */
    public function apply(VocabDeck $deck, ?array $clean, bool $remove): array
    {
        $none = ['new' => null, 'old' => null];
        if (! $clean && ! $remove) {
            return $none;
        }
        $deck->cover_path = VocabDeck::query()->whereKey($deck->id)->lockForUpdate()->value('cover_path');
        $deck->syncOriginalAttribute('cover_path');
        if (! $clean && ! $deck->cover_path) {
            return $none;
        }
        $old = $deck->cover_path;
        $new = null;
        if ($clean) {
            $new = "deck-covers/{$deck->public_id}/cover-".bin2hex(random_bytes(16)).'.'.$clean['ext'];
            if (! Storage::disk('local')->put($new, $clean['data'], 'private')) {
                throw new RuntimeException('The deck cover could not be stored.');
            }
        }
        try {
            $deck->forceFill(['cover_path' => $new])->save();
        } catch (\Throwable $e) {
            $this->delete($new);
            throw $e;
        }

        return ['new' => $new, 'old' => $old];
    }

    /** Runs `$work` (a transaction that fills `$result` from `apply`) and then deletes the replaced file, or the new one on failure. */
    public function finish(callable $work, array &$result): mixed
    {
        try {
            $out = $work();
        } catch (\Throwable $e) {
            $this->delete($result['new'] ?? null);
            throw $e;
        }
        $this->delete($result['old'] ?? null);

        return $out;
    }

    public function delete(?string $path): void
    {
        if (! $path || ! preg_match(self::PATH_PATTERN, $path)) {
            return;
        }
        $disk = Storage::disk('local');
        if ($disk->exists($path) && ! $disk->delete($path)) {
            throw new RuntimeException('The previous deck cover could not be removed.');
        }
    }

    /** Streams the cover, 404 when the deck has none. */
    public function response(VocabDeck $deck, string $cacheControl = 'private, no-cache')
    {
        $path = $deck->cover_path;
        abort_unless($path && preg_match(self::PATH_PATTERN, $path) && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, [
            'Cache-Control' => $cacheControl,
            'X-Content-Type-Options' => 'nosniff',
            'Cross-Origin-Resource-Policy' => 'same-site',
        ]);
    }
}
