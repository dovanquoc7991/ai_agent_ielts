<?php

namespace Tests\Feature\Exams;

use App\Services\Exams\ExamImportService;
use Tests\Feature\Auth\AuthTestCase;

/** Every real file of the free Reading pack converts cleanly: one part, 10 to 14 questions, all keyed. */
class ReadingFreePackContentTest extends AuthTestCase
{
    public function test_every_content_file_converts_without_errors(): void
    {
        $files = glob(database_path('seeders/data/reading_free/*.json')) ?: [];
        if ($files === []) {
            $this->markTestSkipped('database/seeders/data/reading_free/ has no content files yet.');
        }
        $import = app(ExamImportService::class);

        foreach ($files as $file) {
            $name = basename($file);
            $json = json_decode((string) file_get_contents($file), true);
            $this->assertIsArray($json, "$name is not valid JSON");
            $parts = $json['tests'] ?? (array_is_list($json) ? $json : [$json]);
            $this->assertCount(1, $parts, "$name must hold exactly one part");

            $draft = $import->convert('READING', 'BOTH', $parts);
            $this->assertCount(1, $draft['parts'], $name);
            $part = $draft['parts'][0];
            $errors = array_filter($part['issues'], fn ($i) => $i['severity'] === 'ERROR');
            $this->assertSame([], array_values(array_map(fn ($i) => "{$i['code']} at {$i['path']}", $errors)), "$name has error issues");
            $this->assertTrue($part['importable'], $name);

            $questions = 0;
            foreach ($part['groups'] as $g) {
                $this->assertFalse($g['skipped'], "$name has a skipped group");
                foreach ($g['questions'] as $q) {
                    $questions++;
                    $this->assertNotEmpty($q['answers'], "$name has a question without an answer");
                }
            }
            $this->assertGreaterThanOrEqual(10, $questions, "$name has too few questions");
            $this->assertLessThanOrEqual(14, $questions, "$name has too many questions");
        }
    }
}
