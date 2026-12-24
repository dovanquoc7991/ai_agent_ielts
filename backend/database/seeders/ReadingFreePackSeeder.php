<?php

namespace Database\Seeders;

use App\Enums\BundleStatus;
use App\Enums\PublicationStatus;
use App\Enums\Role;
use App\Models\ExamBundle;
use App\Models\ExamSet;
use App\Models\User;
use App\Services\Bundles\BundleAdminService;
use App\Services\Exams\ExamAdminService;
use App\Services\Exams\ExamImportService;
use App\Services\Exams\ExamPublishService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Production-safe, run explicitly: `php artisan db:seed --class=ReadingFreePackSeeder`.
 * Imports every JSON file in database/seeders/data/reading_free/ (one single-part Reading test each, the
 * `ielts-single-test` import shape) as a READY, PUBLISHED PART_TEST exam set, then puts them all in one free
 * bundle (price 0 = trial, ADR-023). Idempotent: a set is found by its slug `reading-free-<file name>`; the import
 * service's source hash also refuses to import the same content twice. A file that fails validation is skipped
 * with a warning.
 */
class ReadingFreePackSeeder extends Seeder
{
    public const BUNDLE_SLUG = 'free-reading-pack';

    /** Overridable (tests only). */
    public ?string $dataDir = null;

    public function run(ExamImportService $import, ExamAdminService $exams, ExamPublishService $publisher, BundleAdminService $bundles): void
    {
        $admin = User::query()->where('role', Role::ADMIN->value)->orderBy('id')->first();
        if ($admin === null) {
            $this->command?->warn('No ADMIN user found; create one first (AdminUserSeeder).');

            return;
        }

        $files = glob(($this->dataDir ?? database_path('seeders/data/reading_free')).'/*.json') ?: [];
        sort($files);

        $setIds = [];
        foreach ($files as $file) {
            $id = $this->seedFile($file, $import, $exams, $publisher, $admin);
            if ($id !== null) {
                $setIds[] = $id;
            }
        }
        if ($setIds === []) {
            $this->warn('No published Reading sets; the bundle was not created.');

            return;
        }

        $data = [
            'title_en' => 'Free Reading Practice Pack', 'title_vi' => 'Gói luyện đọc IELTS miễn phí',
            'description_en' => 'Free IELTS Reading practice: single-passage tests for Parts 1, 2 and 3. Claim it at no cost and practise at your own pace.',
            'description_vi' => 'Luyện đọc IELTS miễn phí: các đề một bài đọc cho Part 1, 2 và 3. Nhận miễn phí và luyện tập theo tốc độ của bạn.',
            'price_amount' => 0, 'currency' => 'USD', 'validity_days' => 30,
        ];
        $bundle = ExamBundle::query()->where('slug', self::BUNDLE_SLUG)->first();
        if ($bundle === null) {
            $bundle = $bundles->create($data + ['slug' => self::BUNDLE_SLUG], $admin);
        } else {
            $bundle = $bundles->update($bundle, $data, $admin);
        }
        $bundles->addItems($bundle, $setIds, $admin); // already-current items are left alone
        $bundles->setStatus($bundle, BundleStatus::PUBLISHED, $admin);
        $this->command?->info('Free Reading Practice Pack: '.count($setIds).' set(s) in the bundle.');
    }

    /** @return string|null public id of the PUBLISHED exam set for this file */
    private function seedFile(string $file, ExamImportService $import, ExamAdminService $exams, ExamPublishService $publisher, User $admin): ?string
    {
        $name = basename($file, '.json');
        $slug = 'reading-free-'.Str::slug($name);

        $set = ExamSet::query()->where('slug', $slug)->first();
        if ($set === null) {
            $set = $this->importFile($file, $name, $slug, $import, $exams, $admin);
            if ($set === null) {
                return null;
            }
        }
        if ($set->status !== PublicationStatus::PUBLISHED) {
            $version = $set->versions()->where('status', PublicationStatus::DRAFT->value)->orderBy('version')->first();
            if ($version === null) {
                $this->warn("$name: the exam set is not published and has no draft version.");

                return null;
            }
            try {
                $publisher->publish($set, $version, $admin);
            } catch (ValidationException $e) {
                $this->warn("$name: publish failed (".implode(', ', array_keys($e->errors())).').');

                return null;
            }
        }

        return $set->public_id;
    }

    private function importFile(string $file, string $name, string $slug, ExamImportService $import, ExamAdminService $exams, User $admin): ?ExamSet
    {
        $json = json_decode((string) file_get_contents($file), true);
        $parts = is_array($json) ? ($json['tests'] ?? (array_is_list($json) ? $json : [$json])) : [];
        if (count($parts) !== 1 || ! is_array($parts[0])) {
            $this->warn("$name: expected exactly one test in the file.");

            return null;
        }
        $number = (int) ($parts[0]['part_number'] ?? 0);
        if (trim((string) ($parts[0]['title'] ?? '')) === '') {
            $parts[0]['title'] = 'Reading Practice – Part '.$number.' – '.(preg_match('/(\d+)$/', $name, $m) ? $m[1] : $name);
        }

        $draft = $import->convert('READING', 'BOTH', $parts);
        $part = $draft['parts'][0];
        $errors = array_values(array_unique(array_column(array_filter($part['issues'], fn ($i) => $i['severity'] === 'ERROR'), 'code')));
        if (! $part['importable'] || $errors !== []) {
            $this->warn("$name: not importable (".implode(', ', $errors ?: ['import_not_importable']).').');

            return null;
        }
        $groups = array_values(array_filter($part['groups'], fn ($g) => ! $g['skipped']));
        if (count($groups) !== count($part['groups'])) {
            $this->warn("$name: a group was skipped by the converter; file not imported.");

            return null;
        }

        try {
            $result = $import->commit([
                'skill' => 'READING', 'module' => 'BOTH', 'confirm_original' => true, 'mark_ready' => true,
                'target' => ['mode' => 'new_set', 'title' => $part['passage']['title']],
                'parts' => [[
                    'part_number' => $part['part_number'], 'passage' => $part['passage'],
                    'groups' => array_map(fn ($g) => array_intersect_key($g, array_flip(['question_type', 'title', 'instruction', 'payload', 'questions'])), $groups),
                ]],
            ], $admin);
        } catch (ValidationException $e) {
            $this->warn("$name: import rejected (".implode(', ', array_keys($e->errors())).').');

            return null;
        } catch (\Throwable $e) {
            $this->warn("$name: import failed (".class_basename($e).': '.$e->getMessage().').');

            return null;
        }

        $set = ExamSet::query()->where('public_id', $result['exam_set']['id'])->firstOrFail();

        return $exams->updateSet($set, ['slug' => $slug], $admin); // the stable slug makes re-runs idempotent
    }

    private function warn(string $message): void
    {
        $this->command?->warn($message);
        Log::warning('ReadingFreePackSeeder: '.$message);
    }
}
