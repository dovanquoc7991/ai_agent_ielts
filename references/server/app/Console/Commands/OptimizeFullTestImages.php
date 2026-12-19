<?php

namespace App\Console\Commands;

use App\Services\ImageOptimizer;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class OptimizeFullTestImages extends Command
{
    protected $signature = 'images:optimize-full-tests {--scope=all : full-tests | sections | all} {--dry-run}';
    protected $description = 'Convert test images to resized WebP and update their URLs (full tests, and single reading/listening sections)';

    private const TARGETS = [
        'full-tests' => [
            ['full_tests', 'backgroundImageURL'],
            ['full_test_background_images', 'url'],
        ],
        // Single Reading / Listening tests (Practice page).
        'sections' => [
            ['sections', 'backgroundImageURL'],
        ],
    ];

    public function handle(): int
    {
        $dry = (bool) $this->option('dry-run');
        $scope = (string) $this->option('scope');
        $cache = []; // old url => new url (or null)

        $targets = $scope === 'all'
            ? array_merge(...array_values(self::TARGETS))
            : (self::TARGETS[$scope] ?? null);
        if ($targets === null) {
            $this->error('Invalid --scope. Use full-tests, sections or all.');
            return self::FAILURE;
        }

        foreach ($targets as [$table, $column]) {
            $query = DB::table($table)->select('id', $column);
            if ($table === 'sections') {
                $query->whereIn(DB::raw('LOWER(type)'), ['reading', 'listening']);
            }
            $rows = $query->get();
            foreach ($rows as $row) {
                $old = trim((string) $row->$column);
                if ($old === '' || !preg_match('/\.(png|jpe?g)$/i', $old)) {
                    continue;
                }

                if (!array_key_exists($old, $cache)) {
                    $cache[$old] = $this->convert($old, $dry);
                }
                $new = $cache[$old];
                if (!$new) {
                    continue;
                }

                $this->line("[$table #{$row->id}] $old -> $new");
                if (!$dry) {
                    DB::table($table)->where('id', $row->id)->update([$column => $new]);
                }
            }
        }

        $this->info($dry ? 'Dry run only, nothing changed.' : 'Done. Originals were kept on disk.');
        return self::SUCCESS;
    }

    /** Returns the new .webp URL, or null if the file is not local / cannot be converted. */
    private function convert(string $url, bool $dry): ?string
    {
        // Only handle files served from our own uploads/images folder.
        if (!preg_match('#/uploads/images/([^/?]+)$#', $url, $m)) {
            return null;
        }

        $source = public_path('uploads/images/' . $m[1]);
        if (!is_file($source)) {
            $this->warn("missing file: {$m[1]}");
            return null;
        }

        $webpName = preg_replace('/\.(png|jpe?g)$/i', '.webp', $m[1]);
        $dest = public_path('uploads/images/' . $webpName);

        if (!is_file($dest) && !$dry && !ImageOptimizer::toWebp($source, $dest)) {
            $this->warn("failed to convert: {$m[1]}");
            return null;
        }

        return preg_replace('/\.(png|jpe?g)$/i', '.webp', $url);
    }
}
