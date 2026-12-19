<?php

namespace App\Console\Commands;

use App\Services\ImageOptimizer;
use Illuminate\Console\Command;

class OptimizeUploadedImages extends Command
{
    protected $signature = 'images:optimize {--dry-run}';
    protected $description = 'Create resized .webp copies of large PNG/JPG files in public/uploads/images (originals are kept)';

    public function handle(): int
    {
        $dir = public_path('uploads/images');
        $files = glob($dir . '/*.{png,jpg,jpeg,PNG,JPG,JPEG}', GLOB_BRACE) ?: [];
        $saved = 0;

        foreach ($files as $path) {
            $webp = preg_replace('/\.(png|jpe?g)$/i', '.webp', $path);
            if (is_file($webp)) {
                continue;
            }
            if ($this->option('dry-run')) {
                $this->line('would convert ' . basename($path));
                continue;
            }
            if (ImageOptimizer::toWebp($path, $webp)) {
                $saved += filesize($path) - filesize($webp);
                $this->line(basename($path) . ' -> ' . basename($webp));
            } else {
                $this->warn('failed: ' . basename($path));
            }
        }

        $this->info('Saved ~' . round($saved / 1048576, 1) . ' MB. Originals kept; update DB URLs to .webp to use them.');
        return self::SUCCESS;
    }
}
