<?php

namespace App\Services\Vocabulary;

use App\Enums\VocabWordStatus;
use App\Exceptions\ReasonedValidationException;
use App\Models\User;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Support\AuditLogger;
use Generator;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * CSV import and export of the word bank (VOC-30). One row per sense; consecutive rows with the same headword and
 * part of speech are the senses of one word. The unit of commit is the word: a word with any invalid row is skipped
 * as a whole and every error is listed, other words are committed. Existing headword + pos are reported as
 * duplicates and never overwritten. Cell content is never logged and the uploaded file is read from its temporary
 * path only (never stored).
 */
class WordCsvService
{
    public const COLUMNS = [
        'headword', 'pos', 'ipa_uk', 'ipa_us', 'cefr', 'band_min', 'band_max', 'topics', 'definition_en', 'meaning_vi',
        'example_en', 'example_vi', 'collocations', 'synonyms', 'antonyms', 'usage_note_en', 'usage_note_vi', 'source', 'licence',
    ];

    public const MAX_ROWS = 2000;

    private const WORD_COLUMNS = ['ipa_uk', 'ipa_us', 'cefr', 'band_min', 'band_max', 'topics', 'usage_note_en', 'usage_note_vi', 'source', 'licence'];

    private const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

    public function __construct(private readonly WordAdminService $words) {}

    /**
     * HTTP import never publishes (controller passes the default); `$publish` exists for the seeder only.
     *
     * @return array<string, mixed> report: counts and one entry per data row
     */
    public function import(string $path, bool $dryRun, ?User $actor = null, ?Request $request = null, bool $publish = false): array
    {
        $records = $this->read($path);
        $topics = VocabTopic::query()->pluck('id', 'slug')->all();

        $groups = $this->group($records, $topics);
        $existing = $this->existingKeys($groups);

        $report = ['dry_run' => $dryRun, 'rows_total' => count($records), 'rows_with_errors' => 0, 'words_total' => count($groups),
            'words_created' => 0, 'words_valid' => 0, 'words_published' => 0, 'words_duplicate' => 0, 'words_skipped' => 0, 'rows' => []];

        foreach ($groups as $g) {
            $groupHasError = collect($g['rows'])->contains(fn ($r) => $r['errors'] !== []);
            $isDuplicate = ! $groupHasError && isset($existing[$g['key'].'|'.$g['pos']]);
            $outcome = match (true) {
                $groupHasError => 'skipped',
                $isDuplicate => 'duplicate',
                default => 'ok',
            };

            if ($outcome === 'ok' && ! $dryRun) {
                $saved = $this->commit($g, $actor, $publish);
                if ($saved === null) {
                    $outcome = 'error';
                    $g['rows'][0]['errors'][] = 'The word could not be saved.';
                } else {
                    $report['words_created']++;
                    $report['words_published'] += $saved ? 1 : 0;
                }
            }
            match ($outcome) {
                'skipped', 'error' => $report['words_skipped']++,
                'duplicate' => $report['words_duplicate']++,
                default => $report['words_valid']++,
            };

            foreach ($g['rows'] as $r) {
                $status = $r['errors'] !== [] ? 'error' : $outcome;
                $report['rows_with_errors'] += $r['errors'] !== [] ? 1 : 0;
                $report['rows'][] = ['line' => $r['line'], 'headword' => $r['headword'], 'pos' => $r['pos'], 'status' => $status,
                    'errors' => $r['errors']];
            }
        }
        usort($report['rows'], fn ($a, $b) => $a['line'] <=> $b['line']);

        if (! $dryRun && $actor !== null) {
            AuditLogger::record('vocab_import.completed', $actor, $request, [
                'rows_total' => $report['rows_total'], 'words_created' => $report['words_created'],
                'words_duplicate' => $report['words_duplicate'], 'words_skipped' => $report['words_skipped'],
            ]);
        }

        return $report;
    }

    /** Streams the bank in the import format: one row per sense, word-level columns on the first row of a word only. */
    public function exportRows(array $filters = []): Generator
    {
        yield self::COLUMNS;

        $query = VocabWord::query()->with(['senses', 'topics'])->orderBy('id');
        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if (! empty($filters['topic'])) {
            $query->whereHas('topics', fn ($q) => $q->where('slug', $filters['topic']));
        }

        foreach ($query->lazyById(200) as $word) {
            $first = true;
            foreach ($word->senses->isEmpty() ? [null] : $word->senses as $sense) {
                $row = [
                    'headword' => $word->headword, 'pos' => $word->pos,
                    'ipa_uk' => $first ? $word->ipa_uk : null, 'ipa_us' => $first ? $word->ipa_us : null,
                    'cefr' => $first ? $word->cefr : null,
                    'band_min' => $first && $word->band_min !== null ? (string) (float) $word->band_min : null,
                    'band_max' => $first && $word->band_max !== null ? (string) (float) $word->band_max : null,
                    'topics' => $first ? $word->topics->pluck('slug')->sort()->implode('|') : null,
                    'definition_en' => $sense?->definition_en, 'meaning_vi' => $sense?->meaning_vi,
                    'example_en' => $sense?->example_en, 'example_vi' => $sense?->example_vi,
                    'collocations' => $this->joinList($sense?->collocations), 'synonyms' => $this->joinList($sense?->synonyms),
                    'antonyms' => $this->joinList($sense?->antonyms),
                    'usage_note_en' => $first ? $word->usage_note_en : null, 'usage_note_vi' => $first ? $word->usage_note_vi : null,
                    'source' => $first ? $word->source : null, 'licence' => $first ? $word->licence : null,
                ];
                yield array_map(fn ($c) => VocabularyText::exportCell($row[$c]), self::COLUMNS);
                $first = false;
            }
        }
    }

    // --- reading ---

    /** @return array<int, array{line: int, cells: array<string, ?string>}> data records; header is record 1 */
    private function read(string $path): array
    {
        $content = (string) file_get_contents($path);
        if (str_starts_with($content, "\xEF\xBB\xBF")) {
            $content = substr($content, 3);
        }
        if (! mb_check_encoding($content, 'UTF-8')) {
            throw ReasonedValidationException::reason('invalid_encoding', ['file' => ['The file must be UTF-8 encoded.']]);
        }
        $stream = fopen('php://temp', 'r+');
        fwrite($stream, $content);
        rewind($stream);
        unset($content);

        $header = fgetcsv($stream, 0, ',', '"', '');
        $header = is_array($header) ? array_map(fn ($h) => mb_strtolower(trim((string) $h)), $header) : [];
        $missing = array_values(array_diff(self::COLUMNS, $header));
        $unknown = array_values(array_diff($header, self::COLUMNS));
        if ($missing !== [] || $unknown !== [] || count($header) !== count(self::COLUMNS)) {
            $msg = [];
            $missing && $msg[] = 'Missing columns: '.implode(', ', $missing).'.';
            $unknown && $msg[] = 'Unknown columns: '.implode(', ', array_map(fn ($c) => mb_substr($c, 0, 40), $unknown)).'.';
            $msg || $msg[] = 'Duplicate columns in the header.';
            throw ReasonedValidationException::reason('invalid_header', ['file' => $msg]);
        }

        $records = [];
        $line = 1;
        while (($row = fgetcsv($stream, 0, ',', '"', '')) !== false) {
            $line++;
            if ($row === [null] || $row === []) {
                continue; // blank line
            }
            if (count($records) >= self::MAX_ROWS) {
                throw ReasonedValidationException::reason('too_many_rows', ['file' => ['At most '.self::MAX_ROWS.' data rows are allowed per import.']]);
            }
            $cells = count($row) === count($header) ? array_combine($header, $row) : null;
            $records[] = ['line' => $line, 'cells' => $cells];
        }
        fclose($stream);

        return $records;
    }

    /**
     * Groups consecutive rows of one headword + pos and validates them.
     *
     * @return array<int, array<string, mixed>>
     */
    private function group(array $records, array $topics): array
    {
        $groups = [];
        $seen = [];
        $current = null;

        foreach ($records as $rec) {
            $errors = [];
            if ($rec['cells'] === null) {
                $errors[] = 'Wrong number of columns.';
                $cells = array_fill_keys(self::COLUMNS, '');
            } else {
                $cells = [];
                foreach ($rec['cells'] as $col => $raw) {
                    $cells[$col] = VocabularyText::importCell($raw);
                }
            }

            $headword = $cells['headword'];
            $pos = VocabularyText::pos($cells['pos']);
            $key = $headword === '' ? '' : VocabularyText::key($headword);
            $row = ['line' => $rec['line'], 'headword' => mb_substr($headword, 0, 120), 'pos' => $pos, 'cells' => $cells, 'errors' => $errors];

            $isFirst = $current === null || $current['key'] !== $key || $current['pos'] !== $pos;
            if ($isFirst) {
                if ($current !== null) {
                    $groups[] = $current;
                }
                $current = ['key' => $key, 'pos' => $pos, 'rows' => []];
                if ($key !== '' && isset($seen[$key.'|'.$pos])) {
                    $row['errors'][] = 'This headword and part of speech already appeared earlier in the file; its rows must be consecutive.';
                }
                $seen[$key.'|'.$pos] = true;
                $row['errors'] = array_merge($row['errors'], $rec['cells'] === null ? [] : $this->wordErrors($cells, $pos, $key, $topics));
            } else {
                $row['errors'] = array_merge($row['errors'], $this->continuationErrors($cells, $current['rows'][0]['cells']));
            }
            if ($rec['cells'] !== null) {
                $row['errors'] = array_merge($row['errors'], $this->senseErrors($cells));
            }
            $current['rows'][] = $row;
        }
        if ($current !== null) {
            $groups[] = $current;
        }

        return $groups;
    }

    private function wordErrors(array $c, string $pos, string $key, array $topics): array
    {
        $e = [];
        if ($c['headword'] === '' || $key === '') {
            $e[] = 'headword is required.';
        } elseif (mb_strlen($c['headword']) > 120) {
            $e[] = 'headword must be at most 120 characters.';
        }
        if ($pos === '' || mb_strlen($pos) > 24 || ! preg_match('/^[a-z][a-z .\-]*$/', $pos)) {
            $e[] = 'pos is required (lower case letters, at most 24 characters).';
        }
        $this->max($e, $c, ['ipa_uk' => 80, 'ipa_us' => 80, 'usage_note_en' => 300, 'usage_note_vi' => 300, 'source' => 160, 'licence' => 80]);
        foreach (['source', 'licence'] as $required) {
            if ($c[$required] === '') {
                $e[] = "{$required} is required.";
            }
        }
        if ($c['cefr'] !== '' && ! in_array(mb_strtoupper($c['cefr']), self::CEFR, true)) {
            $e[] = 'cefr must be one of A1, A2, B1, B2, C1, C2.';
        }
        $band = [];
        foreach (['band_min', 'band_max'] as $b) {
            if ($c[$b] === '') {
                continue;
            }
            // The raw value is checked: a leading sign ("-1", "+5") is an error, not something to strip.
            if (! preg_match('/^\d+(\.\d+)?$/', $c[$b]) || (float) $c[$b] < 0 || (float) $c[$b] > 9 || fmod((float) $c[$b] * 2, 1) != 0) {
                $e[] = "{$b} must be a band from 0 to 9 in steps of 0.5.";
            } else {
                $band[$b] = (float) $c[$b];
            }
        }
        if (count($band) === 2 && $band['band_min'] > $band['band_max']) {
            $e[] = 'band_min must not exceed band_max.';
        }
        $slugs = $this->pipe($c['topics']);
        if (count($slugs) > 10) {
            $e[] = 'At most 10 topics per word.';
        }
        foreach ($slugs as $slug) {
            if (! isset($topics[mb_strtolower($slug)])) {
                $e[] = 'Unknown topic slug: '.mb_substr($slug, 0, 60).'.';
            }
        }

        return $e;
    }

    /** Word-level columns on later rows of a word may be blank or equal to the first row. */
    private function continuationErrors(array $c, array $first): array
    {
        $e = [];
        foreach (self::WORD_COLUMNS as $col) {
            if ($c[$col] !== '' && mb_strtolower($c[$col]) !== mb_strtolower($first[$col])) {
                $e[] = "{$col} differs from the first row of this word.";
            }
        }

        return $e;
    }

    private function senseErrors(array $c): array
    {
        $e = [];
        foreach (['definition_en', 'meaning_vi'] as $required) {
            if ($c[$required] === '') {
                $e[] = "{$required} is required.";
            }
        }
        $this->max($e, $c, ['definition_en' => 1000, 'meaning_vi' => 1000, 'example_en' => 300, 'example_vi' => 300]);
        foreach (['collocations', 'synonyms', 'antonyms'] as $list) {
            $items = $this->pipe($c[$list]);
            if (count($items) > 20 || collect($items)->contains(fn ($i) => mb_strlen($i) > 100)) {
                $e[] = "{$list} allows at most 20 items of 100 characters.";
            }
        }

        return $e;
    }

    private function max(array &$errors, array $cells, array $limits): void
    {
        foreach ($limits as $col => $limit) {
            if (mb_strlen($cells[$col]) > $limit) {
                $errors[] = "{$col} must be at most {$limit} characters.";
            }
        }
    }

    /** @return array<int, string> */
    private function pipe(?string $cell): array
    {
        return array_values(array_filter(array_map('trim', explode('|', (string) $cell)), fn ($v) => $v !== ''));
    }

    private function joinList(?array $items): ?string
    {
        return $items ? implode('|', array_map(fn ($i) => str_replace('|', '/', (string) $i), $items)) : null;
    }

    /** @return array<string, true> "key|pos" of words already in the bank */
    private function existingKeys(array $groups): array
    {
        $keys = array_values(array_unique(array_filter(array_column($groups, 'key'))));
        $found = [];
        foreach (array_chunk($keys, 500) as $chunk) {
            foreach (VocabWord::query()->whereIn('headword_key', $chunk)->get(['headword_key', 'pos']) as $w) {
                $found[$w->headword_key.'|'.$w->pos] = true;
            }
        }

        return $found;
    }

    /**
     * Writes one valid word group.
     *
     * @return bool|null whether it was published; null when the database refused it (reported, never logged with content)
     */
    private function commit(array $g, ?User $actor, bool $publish): ?bool
    {
        $first = $g['rows'][0]['cells'];
        $data = [
            'headword' => $first['headword'], 'pos' => $g['pos'], 'ipa_uk' => $first['ipa_uk'] ?: null, 'ipa_us' => $first['ipa_us'] ?: null,
            'cefr' => $first['cefr'] !== '' ? mb_strtoupper($first['cefr']) : null,
            'band_min' => $first['band_min'] !== '' ? $first['band_min'] : null, 'band_max' => $first['band_max'] !== '' ? $first['band_max'] : null,
            'usage_note_en' => $first['usage_note_en'] ?: null, 'usage_note_vi' => $first['usage_note_vi'] ?: null,
            'source' => $first['source'], 'licence' => $first['licence'],
            'topics' => array_map('mb_strtolower', $this->pipe($first['topics'])),
            'senses' => array_map(fn ($r) => [
                'definition_en' => $r['cells']['definition_en'], 'meaning_vi' => $r['cells']['meaning_vi'],
                'example_en' => $r['cells']['example_en'] ?: null, 'example_vi' => $r['cells']['example_vi'] ?: null,
                'collocations' => $this->pipe($r['cells']['collocations']) ?: null,
                'synonyms' => $this->pipe($r['cells']['synonyms']) ?: null,
                'antonyms' => $this->pipe($r['cells']['antonyms']) ?: null,
            ], $g['rows']),
        ];

        try {
            return DB::transaction(function () use ($data, $actor, $publish) {
                $word = $this->words->persist($data, $actor);
                if (! $publish) {
                    return false;
                }
                $word->load(['senses', 'topics']);
                if ($this->words->publishErrors($word) !== []) {
                    return false;
                }
                $word->forceFill(['status' => VocabWordStatus::PUBLISHED, 'reviewed_by' => $actor?->id, 'reviewed_at' => now()])->save();

                return true;
            });
        } catch (QueryException) {
            return null;
        } catch (\Throwable $e) {
            // Duplicate raced in between the check and the insert: report it as a skipped word.
            if ($e instanceof HttpException && $e->getStatusCode() === 409) {
                return null;
            }
            throw $e;
        }
    }
}
