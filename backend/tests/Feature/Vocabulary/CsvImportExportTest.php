<?php

namespace Tests\Feature\Vocabulary;

use App\Models\AuditLog;
use App\Models\VocabSense;
use App\Models\VocabWord;
use App\Services\Vocabulary\VocabularyText;
use App\Services\Vocabulary\WordCsvService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;

class CsvImportExportTest extends VocabularyTestCase
{
    private const URL = '/api/v1/admin/vocabulary/imports';

    protected function setUp(): void
    {
        parent::setUp();
        $this->topic('education');
        $this->topic('health');
        $this->actingAs($this->admin);
    }

    private function upload(string $csv, bool $dry, string $name = 'words.csv')
    {
        return $this->post(self::URL, ['file' => UploadedFile::fake()->createWithContent($name, $csv), 'dry_run' => $dry ? '1' : '0'], ['Accept' => 'application/json']);
    }

    /** Blank word-level columns of a continuation row. */
    private function more(string $headword, array $over = []): array
    {
        return $this->row($over + ['headword' => $headword, 'topics' => '', 'cefr' => '', 'band_min' => '', 'band_max' => '', 'source' => '', 'licence' => '']);
    }

    public function test_dry_run_reports_without_writing(): void
    {
        $csv = $this->csv([$this->row(), $this->row(['headword' => 'bad', 'cefr' => 'Z9', 'topics' => 'nope', 'meaning_vi' => '', 'source' => ''])]);
        $res = $this->upload($csv, true)->assertOk()
            ->assertJsonPath('data.dry_run', true)->assertJsonPath('data.rows_total', 2)->assertJsonPath('data.words_valid', 1)
            ->assertJsonPath('data.words_skipped', 1)->assertJsonPath('data.rows.0.line', 2)->assertJsonPath('data.rows.0.status', 'ok')
            ->assertJsonPath('data.rows.1.line', 3)->assertJsonPath('data.rows.1.status', 'error');
        $errors = implode(' ', $res->json('data.rows.1.errors'));
        foreach (['cefr', 'Unknown topic', 'meaning_vi is required', 'source is required'] as $needle) {
            $this->assertStringContainsString($needle, $errors);
        }
        $this->assertSame(0, VocabWord::query()->count());
        $this->assertSame(0, AuditLog::query()->where('action', 'vocab_import.completed')->count());
    }

    public function test_commit_creates_drafts_groups_senses_and_skips_invalid_words(): void
    {
        $csv = $this->csv([
            $this->row(['headword' => 'resilient', 'ipa_uk' => 'rizilient', 'synonyms' => 'tough|hardy']),
            $this->more('resilient', ['definition_en' => 'Second sense.', 'meaning_vi' => 'nghia 2', 'example_en' => '']),
            $this->row(['headword' => 'broken', 'cefr' => 'Q']),
            $this->more('broken'),
            $this->row(['headword' => 'viable', 'topics' => 'education|health']),
        ]);
        $this->upload($csv, false)->assertStatus(201)
            ->assertJsonPath('data.words_total', 3)->assertJsonPath('data.words_created', 2)->assertJsonPath('data.words_skipped', 1)
            ->assertJsonPath('data.rows.2.status', 'error')->assertJsonPath('data.rows.3.status', 'skipped');

        $this->assertSame(['resilient', 'viable'], VocabWord::query()->orderBy('id')->pluck('headword')->all());
        $word = VocabWord::query()->where('headword', 'resilient')->firstOrFail();
        $this->assertSame('DRAFT', $word->status->value);
        $this->assertCount(2, $word->senses);
        $this->assertSame(['tough', 'hardy'], $word->senses[0]->synonyms);
        $this->assertSame(['highly resilient', 'remain resilient'], $word->senses[0]->collocations);
        $this->assertSame('Project original', $word->source);
        $this->assertSame($this->admin->id, $word->created_by);
        $this->assertCount(2, VocabWord::query()->where('headword', 'viable')->first()->topics);
        $this->assertSame(2, $this->audit('vocab_import.completed')->after['words_created']);
    }

    public function test_existing_headword_is_a_duplicate_and_not_overwritten(): void
    {
        $existing = $this->word('resilient', 'PUBLISHED', ['pos' => 'adjective']);
        $res = $this->upload($this->csv([$this->row(['definition_en' => 'NEWDEF'])]), false)->assertStatus(201)
            ->assertJsonPath('data.words_duplicate', 1)->assertJsonPath('data.words_created', 0)->assertJsonPath('data.rows.0.status', 'duplicate');
        $this->assertSame(1, VocabWord::query()->count());
        $this->assertSame('PUBLISHED', $existing->fresh()->status->value);
        $this->assertStringNotContainsString('NEWDEF', (string) VocabSense::query()->first()->definition_en);
        $this->assertSame([], $res->json('data.rows.0.errors'));
    }

    public function test_non_consecutive_repeat_and_conflicting_continuation_are_errors(): void
    {
        $csv = $this->csv([
            $this->row(['headword' => 'alpha']),
            $this->row(['headword' => 'beta']),
            $this->row(['headword' => 'alpha']),
        ]);
        $res = $this->upload($csv, true)->assertOk()->assertJsonPath('data.words_total', 3);
        $this->assertStringContainsString('consecutive', $res->json('data.rows.2.errors.0'));
        $this->assertSame(0, VocabWord::query()->count());

        $csv = $this->csv([$this->row(['headword' => 'alpha']), $this->more('alpha', ['cefr' => 'A1'])]);
        $this->assertStringContainsString('cefr differs', $this->upload($csv, true)->json('data.rows.1.errors.0'));
    }

    public function test_formula_like_text_is_stored_verbatim_and_export_escapes_it(): void
    {
        $csv = $this->csv([$this->row(['headword' => 'macro', 'definition_en' => '=HYPERLINK("http://evil","x")', 'meaning_vi' => "+cmd|' /C calc'!A0",
            'example_en' => '@SUM(1)', 'usage_note_en' => '-ing forms a gerund'])]);
        $res = $this->upload($csv, false)->assertStatus(201)->assertJsonPath('data.words_created', 1);
        $this->assertSame([], $res->json('data.rows.0.errors'));
        $sense = VocabSense::query()->first();
        $this->assertSame('=HYPERLINK("http://evil","x")', $sense->definition_en);
        $this->assertSame("+cmd|' /C calc'!A0", $sense->meaning_vi);
        $this->assertSame('@SUM(1)', $sense->example_en);
        $this->assertSame('-ing forms a gerund', VocabWord::query()->first()->usage_note_en);

        $out = $this->get('/api/v1/admin/vocabulary/export')->assertOk()->streamedContent();
        $this->assertStringContainsString("'=HYPERLINK", $out);
        $this->assertStringContainsString("'+cmd", $out);
        $this->assertStringContainsString("'@SUM(1)", $out);
        $this->assertStringContainsString("'-ing forms", $out);

        // The export apostrophe is undone on re-import, so the data round-trips unchanged.
        VocabWord::query()->delete();
        $tmp = tempnam(sys_get_temp_dir(), 'vx');
        file_put_contents($tmp, $out);
        app(WordCsvService::class)->import($tmp, false, $this->admin);
        unlink($tmp);
        $this->assertSame('=HYPERLINK("http://evil","x")', VocabSense::query()->first()->definition_en);
        // An apostrophe NOT followed by a formula character is plain text and stays.
        $this->assertSame("'tis", app(VocabularyText::class)::importCell("'tis"));
    }

    public function test_band_columns_reject_signs_in_the_raw_value(): void
    {
        foreach (['-1', '+5', '=5', '6.3', '10', 'abc'] as $bad) {
            $res = $this->upload($this->csv([$this->row(['band_min' => $bad, 'band_max' => ''])]), true)->assertOk();
            $this->assertSame('error', $res->json('data.rows.0.status'), $bad);
            $this->assertStringContainsString('band_min', implode(' ', $res->json('data.rows.0.errors')));
        }
        $this->upload($this->csv([$this->row(['band_min' => '5.5', 'band_max' => '9'])]), true)->assertJsonPath('data.rows.0.status', 'ok');
    }

    public function test_http_import_never_publishes(): void
    {
        $this->upload($this->csv([$this->row()]), false)->assertStatus(201)->assertJsonPath('data.words_published', 0);
        $this->assertSame('DRAFT', VocabWord::query()->first()->status->value);
    }

    public function test_file_and_header_validation(): void
    {
        $cols = WordCsvService::COLUMNS;
        $this->upload($this->csv([$this->row()], ['headword', 'pos']), true)->assertStatus(422)->assertJson(['reason' => 'invalid_header'])->assertJsonValidationErrors('file');
        $this->upload($this->csv([], [...$cols, 'extra']), true)->assertStatus(422)->assertJson(['reason' => 'invalid_header']);
        $this->upload($this->csv([], array_slice($cols, 1)), true)->assertStatus(422)->assertJson(['reason' => 'invalid_header']);
        $this->upload($this->csv([], array_map('strtoupper', $cols)), true)->assertOk(); // header is case-insensitive

        $this->upload("headword,pos\n\xFF\xFEnot utf8\n", true)->assertStatus(422)->assertJson(['reason' => 'invalid_encoding']);
        $this->upload('', true)->assertStatus(422);
        $this->upload($this->csv([$this->row()]), true, 'words.exe')->assertStatus(422)->assertJsonValidationErrors('file');
        $big = $this->csv([$this->row()]).str_repeat('#', 2 * 1024 * 1024);
        $this->upload($big, true)->assertStatus(422)->assertJsonValidationErrors('file');
        $this->post(self::URL, ['dry_run' => '1'], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonValidationErrors('file');
        $this->post(self::URL, ['file' => UploadedFile::fake()->createWithContent('a.csv', $this->csv([])), 'dry_run' => 'maybe'], ['Accept' => 'application/json'])
            ->assertStatus(422)->assertJsonValidationErrors('dry_run');
    }

    public function test_wrong_column_count_and_too_many_rows(): void
    {
        $header = implode(',', WordCsvService::COLUMNS);
        $this->upload($header."\nonly,three,cells\n", true)->assertOk()->assertJsonPath('data.rows.0.status', 'error')
            ->assertJsonPath('data.rows.0.errors.0', 'Wrong number of columns.');

        $rows = array_fill(0, 2001, $this->row());
        $this->upload($this->csv($rows), true)->assertStatus(422)->assertJson(['reason' => 'too_many_rows']);
    }

    public function test_import_does_not_log_content_or_store_the_file(): void
    {
        Log::spy();
        $this->upload($this->csv([$this->row(['headword' => 'confidentialterm'])]), false)->assertStatus(201);
        Log::shouldNotHaveReceived('error');
        $this->assertSame([], glob(storage_path('app/private/*.csv')) ?: []);
        $this->assertFalse(AuditLog::query()->get()->contains(fn ($a) => str_contains(json_encode($a->after), 'confidentialterm')));
    }

    public function test_export_roundtrips_through_import(): void
    {
        $this->upload($this->csv([
            $this->row(['headword' => 'resilient']),
            $this->more('resilient', ['definition_en' => 'Second.', 'meaning_vi' => 'hai']),
            $this->row(['headword' => 'viable', 'pos' => 'adjective', 'topics' => 'health']),
        ]), false)->assertStatus(201);
        VocabWord::query()->where('headword', 'viable')->update(['status' => 'PUBLISHED']);

        $res = $this->get('/api/v1/admin/vocabulary/export')->assertOk();
        $this->assertStringContainsString('text/csv', (string) $res->headers->get('Content-Type'));
        $this->assertStringContainsString('attachment', (string) $res->headers->get('Content-Disposition'));
        $out = $res->streamedContent();
        $this->assertSame(4, count(array_filter(explode("\n", $out)))); // header + 3 senses
        $this->assertStringStartsWith(implode(',', WordCsvService::COLUMNS), $out);
        $this->audit('vocab_export.downloaded');

        $filtered = $this->get('/api/v1/admin/vocabulary/export?status=PUBLISHED&topic=health')->streamedContent();
        $this->assertStringContainsString('viable', $filtered);
        $this->assertStringNotContainsString('
resilient,', $filtered);

        // Re-import of the export into an empty bank reproduces the words.
        VocabWord::query()->delete();
        $tmp = tempnam(sys_get_temp_dir(), 'vx');
        file_put_contents($tmp, $out);
        $report = app(WordCsvService::class)->import($tmp, false, $this->admin);
        unlink($tmp);
        $this->assertSame(2, $report['words_created']);
        $this->assertCount(2, VocabWord::query()->where('headword', 'resilient')->first()->senses);
    }
}
