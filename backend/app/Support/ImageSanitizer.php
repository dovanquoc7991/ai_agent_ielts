<?php

namespace App\Support;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

class ImageSanitizer
{
    private const TYPES = ['image/png' => 'png', 'image/jpeg' => 'jpg'];

    /** @return array{data: string, ext: string} */
    public function sanitize(UploadedFile $file, string $field, int $maxKb, int $minDimension, int $maxDimension): array
    {
        $fail = fn (string $message) => throw ValidationException::withMessages([$field => [$message]]);
        if (! $file->isValid() || $file->getSize() === false || $file->getSize() > $maxKb * 1024) {
            $fail("The image must be a valid file of at most {$maxKb} KB.");
        }

        $realPath = $file->getRealPath();
        $raw = $realPath === false ? false : file_get_contents($realPath);
        if ($raw === false) {
            $fail('The image could not be read.');
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($raw) ?: '';
        if (! isset(self::TYPES[$mime])) {
            $fail('The image must be a PNG or JPEG image.');
        }
        $info = @getimagesizefromstring($raw);
        if ($info === false || $info['mime'] !== $mime) {
            $fail('The file is not a valid image.');
        }
        [$width, $height] = $info;
        if ($width < $minDimension || $height < $minDimension || $width > $maxDimension || $height > $maxDimension) {
            $fail("The image must be between {$minDimension} and {$maxDimension} pixels on each side.");
        }

        if (extension_loaded('gd')) {
            $data = $this->reencode($raw, $mime);
        } else {
            $data = match ($mime) {
                'image/png' => $this->stripPng($raw),
                'image/jpeg' => $this->stripJpeg($raw),
                default => null,
            };
        }
        if ($data === null) {
            $fail('The image could not be processed safely.');
        }

        return ['data' => $data, 'ext' => self::TYPES[$mime]];
    }

    private function reencode(string $raw, string $mime): ?string
    {
        $image = @imagecreatefromstring($raw);
        if ($image === false) {
            return null;
        }
        imagealphablending($image, false);
        imagesavealpha($image, true);
        ob_start();
        $ok = match ($mime) {
            'image/png' => imagepng($image),
            'image/jpeg' => imagejpeg($image, null, 90),
            default => false,
        };
        $output = ob_get_clean();
        imagedestroy($image);

        return $ok && is_string($output) && $output !== '' ? $output : null;
    }

    private function stripPng(string $raw): ?string
    {
        if (! str_starts_with($raw, "\x89PNG\r\n\x1a\n")) {
            return null;
        }
        $keep = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'sRGB', 'gAMA', 'cHRM'];
        $output = substr($raw, 0, 8);
        $position = 8;
        $length = strlen($raw);
        while ($position + 12 <= $length) {
            $size = unpack('N', substr($raw, $position, 4))[1];
            $type = substr($raw, $position + 4, 4);
            if ($position + 12 + $size > $length) {
                return null;
            }
            if (in_array($type, $keep, true)) {
                $output .= substr($raw, $position, 12 + $size);
            }
            $position += 12 + $size;
            if ($type === 'IEND') {
                return $output;
            }
        }

        return null;
    }

    private function stripJpeg(string $raw): ?string
    {
        if (! str_starts_with($raw, "\xFF\xD8")) {
            return null;
        }
        $output = "\xFF\xD8";
        $position = 2;
        $length = strlen($raw);
        while ($position + 4 <= $length) {
            if ($raw[$position] !== "\xFF") {
                return null;
            }
            $marker = ord($raw[$position + 1]);
            if ($marker === 0xFF) {
                $position++;

                continue;
            }
            if ($marker === 0xDA) {
                // Keep the scan only up to its end-of-image marker: bytes after it (appended payloads) are dropped.
                $end = $this->jpegScanEnd($raw, $position);

                return $end === null ? null : $output.substr($raw, $position, $end - $position);
            }
            if ($marker === 0xD9) {
                return $output."\xFF\xD9";
            }
            if (($marker >= 0xD0 && $marker <= 0xD8) || $marker === 0x01) {
                $output .= substr($raw, $position, 2);
                $position += 2;

                continue;
            }
            $size = unpack('n', substr($raw, $position + 2, 2))[1];
            if ($size < 2 || $position + 2 + $size > $length) {
                return null;
            }
            $segment = substr($raw, $position, 2 + $size);
            $isIcc = $marker === 0xE2 && str_starts_with(substr($segment, 4, 12), 'ICC_PROFILE');
            $drop = ($marker >= 0xE1 && $marker <= 0xEF && $marker !== 0xEE && ! $isIcc) || $marker === 0xFE;
            if (! $drop) {
                $output .= $segment;
            }
            $position += 2 + $size;
        }

        return null;
    }

    /**
     * Offset just past the EOI marker that ends the entropy-coded data starting at the SOS marker at $position, or
     * null when the image has none (truncated: refused). Inside a scan, 0xFF is followed by 0x00 (stuffing), RSTn or a
     * marker; segments between scans (progressive JPEG) are skipped by their length.
     */
    private function jpegScanEnd(string $raw, int $position): ?int
    {
        $length = strlen($raw);
        while ($position + 1 < $length) {
            if ($raw[$position] !== "\xFF") {
                $position++;

                continue;
            }
            $marker = ord($raw[$position + 1]);
            if ($marker === 0x00 || ($marker >= 0xD0 && $marker <= 0xD7)) {
                $position += 2;
            } elseif ($marker === 0xFF) {
                $position++;
            } elseif ($marker === 0xD9) {
                return $position + 2;
            } else {
                if ($position + 4 > $length) {
                    return null;
                }
                $size = unpack('n', substr($raw, $position + 2, 2))[1];
                if ($size < 2) {
                    return null;
                }
                $position += 2 + $size;
            }
        }

        return null;
    }
}
