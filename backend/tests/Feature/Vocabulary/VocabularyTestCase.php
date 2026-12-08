<?php

namespace Tests\Feature\Vocabulary;

use App\Models\AuditLog;
use App\Models\User;
use App\Models\VocabSense;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Vocabulary\WordCsvService;
use Tests\Feature\Auth\AuthTestCase;

abstract class VocabularyTestCase extends AuthTestCase
{
    protected User $learner;

    protected User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->learner = User::factory()->create(['password' => self::PASSWORD]);
        $this->admin = User::factory()->admin()->create(['password' => self::PASSWORD]);
    }

    protected function topic(string $slug = 'education'): VocabTopic
    {
        return VocabTopic::query()->firstOrCreate(['slug' => $slug], ['name_en' => ucfirst($slug), 'name_vi' => 'Chu de '.$slug, 'position' => 1]);
    }

    /** A complete word with one sense and one topic, PUBLISHED unless $state says otherwise. */
    protected function word(string $headword = 'curriculum', string $status = 'PUBLISHED', array $over = []): VocabWord
    {
        $word = VocabWord::factory()->create($over + [
            'headword' => $headword, 'headword_key' => mb_strtolower($headword), 'pos' => 'noun', 'status' => $status,
        ]);
        VocabSense::factory()->create(['word_id' => $word->id, 'meaning_vi' => 'chuong trinh '.$headword]);
        $word->topics()->attach($this->topic()->id);

        return $word;
    }

    protected function audit(string $action): AuditLog
    {
        $row = AuditLog::query()->where('action', $action)->latest('id')->first();
        $this->assertNotNull($row, "No audit row for {$action}");

        return $row;
    }

    protected function validWordBody(array $over = []): array
    {
        $this->topic();

        return $over + [
            'headword' => 'Sustainable', 'pos' => 'adjective', 'cefr' => 'C1', 'band_min' => 6.5, 'band_max' => 8,
            'source' => 'Project original', 'licence' => 'Original', 'topics' => ['education'],
            'senses' => [['definition_en' => 'Able to continue over time.', 'meaning_vi' => 'ben vung', 'example_en' => 'Sustainable growth matters.',
                'synonyms' => ['viable', 'lasting']]],
        ];
    }

    /** CSV text from a header (default: the real one) and rows. */
    protected function csv(array $rows, ?array $header = null): string
    {
        $header ??= WordCsvService::COLUMNS;
        $out = fopen('php://temp', 'r+');
        fputcsv($out, $header, ',', '"', '');
        foreach ($rows as $r) {
            fputcsv($out, $r, ',', '"', '');
        }
        rewind($out);

        return stream_get_contents($out);
    }

    /** A CSV row for the real header from named overrides. */
    protected function row(array $over = []): array
    {
        $base = ['headword' => 'resilient', 'pos' => 'adjective', 'ipa_uk' => '', 'ipa_us' => '', 'cefr' => 'C1', 'band_min' => '6.5', 'band_max' => '8',
            'topics' => 'education', 'definition_en' => 'Able to recover quickly.', 'meaning_vi' => 'kien cuong', 'example_en' => 'Resilient people adapt.',
            'example_vi' => '', 'collocations' => 'highly resilient|remain resilient', 'synonyms' => 'tough', 'antonyms' => '', 'usage_note_en' => '',
            'usage_note_vi' => '', 'source' => 'Project original', 'licence' => 'Original'];
        $row = $over + $base;

        return array_map(fn ($c) => $row[$c], WordCsvService::COLUMNS);
    }
}
