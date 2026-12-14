<?php

namespace App\Services\Account;

use App\Models\User;
use App\Support\ImageSanitizer;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AvatarImageService
{
    private const MAX_KB = 2048;

    /** @return array{fields: array<string, mixed>, new_path: ?string, old_path: ?string} */
    public function prepare(User $user, array $fields, ?UploadedFile $image): array
    {
        $oldPath = $user->avatar_image_path;
        $newPath = null;
        $replace = false;

        if ($image) {
            $clean = app(ImageSanitizer::class)->sanitize($image, 'avatar_image', self::MAX_KB, 64, 2048);
            $newPath = "avatars/{$user->id}/avatar-".bin2hex(random_bytes(16)).'.'.$clean['ext'];
            if (! Storage::disk('local')->put($newPath, $clean['data'], 'private')) {
                throw new RuntimeException('The avatar image could not be stored.');
            }
            $fields['avatar_id'] = null;
            $fields['avatar_emoji'] = null;
            $fields['avatar_image_path'] = $newPath;
            $replace = true;
        } elseif (
            (array_key_exists('avatar_id', $fields) && ($fields['avatar_id'] !== $user->avatar_id || $fields['avatar_id'] === null))
            || (array_key_exists('avatar_emoji', $fields) && ($fields['avatar_emoji'] !== $user->avatar_emoji || $fields['avatar_emoji'] === null))
        ) {
            $fields['avatar_id'] = $fields['avatar_id'] ?? null;
            $fields['avatar_emoji'] = $fields['avatar_emoji'] ?? null;
            $fields['avatar_image_path'] = null;
            $replace = true;
        }

        return [
            'fields' => $fields,
            'new_path' => $newPath,
            'old_path' => $replace && $oldPath !== $newPath ? $oldPath : null,
        ];
    }

    /** Streams a stored avatar picture, or 404. The caller decides who may see it. */
    public function response(?string $path): StreamedResponse
    {
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, [
            'Cache-Control' => 'private, no-store',
            'Pragma' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff',
            'Cross-Origin-Resource-Policy' => 'same-site',
        ]);
    }

    public function delete(User $user, ?string $path): void
    {
        if (! $path || ! preg_match('#^avatars/'.$user->id.'/avatar-[a-f0-9]{32}\.(png|jpg|webp)$#', $path)) {
            return;
        }
        $disk = Storage::disk('local');
        if ($disk->exists($path) && ! $disk->delete($path)) {
            throw new RuntimeException('The previous avatar image could not be removed.');
        }
    }
}
