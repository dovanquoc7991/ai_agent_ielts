<?php

namespace App\Services;

class ImageOptimizer
{
    public const MAX_WIDTH = 1000;
    public const WEBP_QUALITY = 80;

    /**
     * Resize (max width) and convert an image to WebP.
     * Returns true on success; on failure nothing is written to $destPath.
     */
    public static function toWebp(string $sourcePath, string $destPath): bool
    {
        if (!function_exists('imagewebp')) {
            return false;
        }

        $info = @getimagesize($sourcePath);
        if (!$info) {
            return false;
        }

        $image = match ($info[2]) {
            IMAGETYPE_JPEG => @imagecreatefromjpeg($sourcePath),
            IMAGETYPE_PNG  => @imagecreatefrompng($sourcePath),
            IMAGETYPE_WEBP => @imagecreatefromwebp($sourcePath),
            default        => false, // gif etc. are left untouched
        };
        if (!$image) {
            return false;
        }

        // Respect EXIF orientation for JPEGs.
        if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
            $exif = @exif_read_data($sourcePath);
            $rotated = match ($exif['Orientation'] ?? 1) {
                3 => imagerotate($image, 180, 0),
                6 => imagerotate($image, -90, 0),
                8 => imagerotate($image, 90, 0),
                default => null,
            };
            if ($rotated) {
                $image = $rotated;
            }
        }

        $width = imagesx($image);
        if ($width > self::MAX_WIDTH) {
            $scaled = imagescale($image, self::MAX_WIDTH, -1, IMG_BICUBIC);
            if ($scaled) {
                $image = $scaled;
            }
        }

        imagepalettetotruecolor($image);
        imagealphablending($image, true);
        imagesavealpha($image, true);

        $ok = imagewebp($image, $destPath, self::WEBP_QUALITY);
        return $ok && is_file($destPath) && filesize($destPath) > 0;
    }
}
