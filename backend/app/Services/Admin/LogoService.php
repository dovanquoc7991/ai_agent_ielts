<?php

namespace App\Services\Admin;

use App\Models\User;
use App\Models\WebsiteSetting;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * Logo upload hardening: type detected from the file CONTENT (never the client name or Content-Type), a
 * PNG/JPEG/WebP whitelist (SVG is rejected: it can carry script), dimension limits, metadata stripped
 * (re-encoded with GD when available, otherwise ancillary PNG chunks / JPEG APPn+COM segments are removed
 * by hand), stored under a random name on the public disk, never under the client filename.
 */
class LogoService
{
    public const DIR = 'branding';

    private const TYPES = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'];

    private const MAX_DIMENSION = 4096;

    private const MIN_DIMENSION = 16;

    public static function maxKb(): int
    {
        return (int) config('site.logo_max_kb', 2048);
    }

    /** Absolute URL of a stored logo path (request host, so it is right behind `artisan serve` and proxies). */
    public static function url(?string $path): ?string
    {
        return $path ? url('storage/'.ltrim($path, '/')) : null;
    }

    /** @return array{logo_path: ?string, logo_url: ?string} */
    public function store(User $actor, UploadedFile $file, ?Request $request = null): array
    {
        $bytes = $this->cleanBytes($file);
        $ext = $bytes['ext'];
        $name = self::DIR.'/logo-'.bin2hex(random_bytes(16)).'.'.$ext;

        $disk = Storage::disk('public');
        $old = $this->currentPath();

        DB::transaction(function () use ($actor, $request, $disk, $name, $bytes, $old) {
            $disk->put($name, $bytes['data'], 'public');
            $row = WebsiteSetting::query()->firstOrNew(['key' => 'logo_path']);
            $row->fill(['group' => 'general', 'value' => $name, 'is_public' => true, 'updated_by' => $actor->id])->save();
            AuditLogger::recordFor('settings.logo_updated', $row, $actor, ['logo_path' => $name], ['logo_path' => $old], $request);
        });
        $this->deleteOwnFile($old, $name);

        return ['logo_path' => $name, 'logo_url' => self::url($name)];
    }

    public function remove(User $actor, ?Request $request = null): void
    {
        $old = $this->currentPath();
        DB::transaction(function () use ($actor, $request, $old) {
            $row = WebsiteSetting::query()->firstOrNew(['key' => 'logo_path']);
            if ($old === null) {
                return;
            }
            $row->fill(['group' => 'general', 'value' => null, 'is_public' => true, 'updated_by' => $actor->id])->save();
            AuditLogger::recordFor('settings.logo_removed', $row, $actor, ['logo_path' => null], ['logo_path' => $old], $request);
        });
        $this->deleteOwnFile($old, null);
    }

    private function currentPath(): ?string
    {
        $v = WebsiteSetting::query()->where('key', 'logo_path')->value('value');

        return is_string($v) && $v !== '' ? $v : null;
    }

    /** Only files this service wrote (branding/logo-*) are ever deleted. */
    private function deleteOwnFile(?string $path, ?string $keep): void
    {
        if ($path && $path !== $keep && preg_match('#^'.self::DIR.'/logo-[a-f0-9]{32}\.(png|jpg|webp)$#', $path)) {
            Storage::disk('public')->delete($path);
        }
    }

    /** @return array{data: string, ext: string} */
    private function cleanBytes(UploadedFile $file): array
    {
        $fail = fn (string $m) => throw ValidationException::withMessages(['logo' => [$m]]);

        if (! $file->isValid() || $file->getSize() === false || $file->getSize() > self::maxKb() * 1024) {
            $fail('The logo must be a valid file of at most '.self::maxKb().' KB.');
        }
        $raw = (string) file_get_contents($file->getRealPath());
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($raw) ?: '';
        if (! isset(self::TYPES[$mime])) {
            $fail('The logo must be a PNG, JPEG or WebP image (SVG is not accepted).');
        }
        $info = @getimagesizefromstring($raw);
        if ($info === false || $info['mime'] !== $mime) {
            $fail('The file is not a valid image.');
        }
        [$w, $h] = $info;
        if ($w > self::MAX_DIMENSION || $h > self::MAX_DIMENSION || $w < self::MIN_DIMENSION || $h < self::MIN_DIMENSION) {
            $fail('The logo must be between '.self::MIN_DIMENSION.' and '.self::MAX_DIMENSION.' pixels on each side.');
        }

        // With GD available, re-encoding is mandatory: if GD cannot decode the file, reject it rather than fall back
        // to the byte-level strippers, which keep data appended after the image (polyglot files).
        if (extension_loaded('gd')) {
            $data = $this->reencode($raw, $mime);
            if ($data === null) {
                $fail('The image could not be processed safely.');
            }

            return ['data' => $data, 'ext' => self::TYPES[$mime]];
        }
        $data = match ($mime) {
            'image/png' => $this->stripPng($raw),
            'image/jpeg' => $this->stripJpeg($raw),
            default => $this->validWebp($raw) ? $raw : null,
        };
        if ($data === null) {
            $fail('The image could not be processed safely.');
        }

        return ['data' => $data, 'ext' => self::TYPES[$mime]];
    }

    private function reencode(string $raw, string $mime): ?string
    {
        $img = @imagecreatefromstring($raw);
        if ($img === false) {
            return null;
        }
        imagealphablending($img, false);
        imagesavealpha($img, true);
        ob_start();
        $ok = match ($mime) {
            'image/png' => imagepng($img),
            'image/jpeg' => imagejpeg($img, null, 90),
            default => function_exists('imagewebp') ? imagewebp($img, null, 90) : false,
        };
        $out = (string) ob_get_clean();
        imagedestroy($img);

        return $ok && $out !== '' ? $out : null;
    }

    /** Keep only rendering chunks; everything after IEND is dropped. */
    private function stripPng(string $raw): ?string
    {
        if (! str_starts_with($raw, "\x89PNG\r\n\x1a\n")) {
            return null;
        }
        $keep = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'sRGB', 'gAMA', 'cHRM'];
        $out = substr($raw, 0, 8);
        $pos = 8;
        $len = strlen($raw);
        while ($pos + 12 <= $len) {
            $size = unpack('N', substr($raw, $pos, 4))[1];
            $type = substr($raw, $pos + 4, 4);
            if ($pos + 12 + $size > $len) {
                return null;
            }
            if (in_array($type, $keep, true)) {
                $out .= substr($raw, $pos, 12 + $size);
            }
            $pos += 12 + $size;
            if ($type === 'IEND') {
                return $out;
            }
        }

        return null; // no IEND: truncated or hostile
    }

    /** Drop APP1..APP15 (EXIF, XMP, ...) and COM; keep JFIF, Adobe and ICC profiles. */
    private function stripJpeg(string $raw): ?string
    {
        if (! str_starts_with($raw, "\xFF\xD8")) {
            return null;
        }
        $out = "\xFF\xD8";
        $pos = 2;
        $len = strlen($raw);
        while ($pos + 4 <= $len) {
            if ($raw[$pos] !== "\xFF") {
                return null;
            }
            $marker = ord($raw[$pos + 1]);
            if ($marker === 0xFF) {
                $pos++;

                continue;
            }
            if ($marker === 0xDA) { // start of scan: entropy-coded data to the end is copied as is
                return $out.substr($raw, $pos);
            }
            if ($marker === 0xD9) {
                return $out."\xFF\xD9";
            }
            if (($marker >= 0xD0 && $marker <= 0xD8) || $marker === 0x01) {
                $out .= substr($raw, $pos, 2);
                $pos += 2;

                continue;
            }
            $size = unpack('n', substr($raw, $pos + 2, 2))[1];
            if ($size < 2 || $pos + 2 + $size > $len) {
                return null;
            }
            $segment = substr($raw, $pos, 2 + $size);
            $isIcc = $marker === 0xE2 && str_starts_with(substr($segment, 4, 12), 'ICC_PROFILE');
            $drop = ($marker >= 0xE1 && $marker <= 0xEF && $marker !== 0xEE && ! $isIcc) || $marker === 0xFE;
            if (! $drop) {
                $out .= $segment;
            }
            $pos += 2 + $size;
        }

        return null;
    }

    private function validWebp(string $raw): bool
    {
        return strlen($raw) > 20 && str_starts_with($raw, 'RIFF') && substr($raw, 8, 4) === 'WEBP'
            && unpack('V', substr($raw, 4, 4))[1] + 8 <= strlen($raw);
    }
}
