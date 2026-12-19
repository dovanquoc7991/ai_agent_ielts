<?php

namespace App\Services\Exams;

use App\Enums\ExamMode;
use App\Enums\MediaKind;
use App\Enums\QuestionType;
use App\Enums\Skill;
use App\Exceptions\ApiProblemException;
use App\Models\ExamSet;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\User;
use App\Services\QuestionBank\QuestionBankService;
use App\Services\QuestionBank\QuestionPayloadValidator;
use App\Support\AuditLogger;
use App\Support\HtmlSanitizer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Reading/Listening fast import (docs/architecture/EXAM_IMPORT.md).
 *
 * convert(): pure. Reads the "references" JSON shape (`ielts-single-test`) tolerantly (unknown fields ignored) and maps
 * it to our bank shape; everything lossy becomes an issue {severity, code, path, params, message}.
 * commit(): one transaction through QuestionBankService / ExamAdminService. Everything is created as DRAFT and never
 * published. Idempotency: `source = "import:<sha256 of the part>"` on passage and groups.
 */
class ExamImportService
{
    public const FORMAT = 'ielts-single-test';

    private const LABELS = [
        'TRUE_FALSE_NOT_GIVEN' => 'True / False / Not Given', 'YES_NO_NOT_GIVEN' => 'Yes / No / Not Given',
        'MULTIPLE_CHOICE_SINGLE' => 'Multiple choice', 'MULTIPLE_CHOICE_MULTI' => 'Multiple choice (several answers)',
        'MATCHING_FEATURES' => 'Matching', 'MATCHING_INFORMATION' => 'Matching information', 'MATCHING' => 'Matching',
        'MATCHING_HEADINGS' => 'Matching headings', 'SUMMARY_COMPLETION' => 'Completion',
        'NOTE_TABLE_FLOWCHART_COMPLETION' => 'Note, table or flow-chart completion',
        'SENTENCE_COMPLETION' => 'Sentence completion', 'FORM_COMPLETION' => 'Form completion',
    ];

    private const MESSAGES = [
        'unsupported_format' => 'Unsupported format "{format}"; expected ielts-single-test.',
        'skill_mismatch' => 'The file is a {declared} test but a {skill} import was chosen.',
        'part_number_invalid' => 'part_number {value} is outside 1..{max} for this skill.',
        'part_number_duplicate' => 'part_number {value} appears more than once.',
        'title_missing' => 'The part has no title; a fallback title was used.',
        'passage_missing' => 'The part has no passage text.',
        'time_ignored' => 'The time limit is ignored (timing is exam configuration).',
        'field_ignored' => 'The field {field} has no equivalent and is ignored.',
        'audio_missing' => 'Upload the audio file for this part before it can be published.',
        'audio_url_ignored' => 'audio_url is never fetched; upload the audio file instead.',
        'audio_asset_not_found' => 'audio_asset_id is not an uploaded AUDIO media asset.',
        'image_dropped' => '{count} image(s) in {location} were dropped.',
        'html_downgraded' => 'Formatting in {location} was simplified (removed: {tags}).',
        'unknown_type' => 'Unknown group type "{type}"; the group is skipped.',
        'type_not_allowed_for_skill' => 'Type {type} is not available for this skill; the group is skipped.',
        'type_override_invalid' => 'The chosen type is not an alternative of this group; ignored.',
        'no_questions' => 'The group has no questions; skipped.',
        'question_text_missing' => 'Question {number} has no text; a placeholder was used.',
        'options_invalid' => 'Expected {min} to {max} options, found {count}; the group is skipped.',
        'answer_not_in_options' => 'The answer is not one of the options; the key is left empty.',
        'answer_invalid' => 'The answer is missing or not valid for this type; the key is left empty.',
        'tri_state_default_key' => 'The key is NOT GIVEN (the references site also uses it as the default for an unkeyed question). Check it.',
        'prompt_derived' => 'The prompt was taken from the instruction.',
        'select_count_invalid' => 'A choose-N group needs 2 or more answers and fewer answers than options.',
        'legend_missing' => 'No legend text for option(s) {labels}; "Option X" was used.',
        'dropdown_downgraded' => 'The inline dropdown became a normal multiple-choice question.',
        'paragraph_unresolved' => 'No {n} marker for this heading in the passage; the paragraph letter is unknown.',
        'placeholder_missing' => 'Question {number} has no {n} blank in the text.',
        'placeholder_orphan' => 'Blank {number} has no matching question and was removed.',
        'template_missing' => 'The group has no text with blanks and not every question has its own text.',
        'template_too_long' => 'The text with blanks is longer than {max} characters.',
        'max_words_inferred' => 'No word limit in the instruction; {max} was inferred from the answers.',
        'numbers_not_contiguous' => 'Question numbers are not consecutive.',
        'numbering_recomputed' => 'Reference numbers {from_first}-{from_last} are recomputed when the exam is published.',
        'validation_failed' => '{message}',
        'client_warning' => '{message}',
    ];

    /** @var list<array{severity: string, code: string, path: string, params: array, message: string}> */
    private array $issues = [];

    public function __construct(
        private readonly QuestionBankService $bank,
        private readonly ExamAdminService $exams,
        private readonly QuestionPayloadValidator $validator,
    ) {}

    // =========================================================================================================
    // convert (pure)
    // =========================================================================================================

    /**
     * @param  list<mixed>  $parts  reference parts
     * @param  array<string, string>  $overrides  "partIndex.groupIndex" => question_type
     * @param  list<array<string, mixed>>  $clientWarnings
     * @return array<string, mixed> ImportDraft
     */
    public function convert(string $skill, string $module, array $parts, array $overrides = [], array $clientWarnings = []): array
    {
        $out = [];
        foreach (array_values($parts) as $i => $raw) {
            $out[] = $this->convertPart($i, $raw, $skill, $overrides);
        }

        // Duplicate part numbers (importable parts only): the later one is not importable.
        $seen = [];
        foreach ($out as &$p) {
            if ($p['importable'] && isset($seen[$p['part_number']])) {
                $p['importable'] = false;
                $p['issues'][] = $this->makeIssue('ERROR', 'part_number_duplicate', "parts.{$p['index']}.part_number", ['value' => $p['part_number']]);
            }
            $seen[$p['part_number']] = true;
        }
        unset($p);
        usort($out, fn ($a, $b) => [$a['part_number'], $a['index']] <=> [$b['part_number'], $b['index']]);

        foreach ($out as &$p) {
            $p['source'] = null;
            $p['duplicate'] = null;
            if ($p['importable']) {
                $p['source'] = 'import:'.$this->hashPart($skill, [
                    'passage' => $p['passage'],
                    'groups' => array_values(array_filter($p['groups'], fn ($g) => ! $g['skipped'])),
                ]);
                $dup = Passage::query()->where('skill', $skill)->where('source', $p['source'])->orderByDesc('id')->first();
                $p['duplicate'] = $dup ? ['passage_id' => $dup->public_id, 'title' => $dup->title] : null;
            }
        }
        unset($p);

        $top = [];
        foreach ($clientWarnings as $w) {
            $top[] = $this->makeIssue('WARNING', 'client_warning', (string) ($w['path'] ?? ''), [
                'client_code' => $w['code'] ?? '', 'message' => mb_substr(trim(strip_tags((string) ($w['message'] ?? $w['code'] ?? ''))), 0, 300),
            ]);
        }

        return ['skill' => $skill, 'module' => $module, 'parts' => $out, 'issues' => $top];
    }

    private function convertPart(int $i, mixed $raw, string $skill, array $overrides): array
    {
        $this->issues = [];
        $at = "parts.$i";
        $raw = is_array($raw) ? $raw : [];
        $importable = true;
        $convertible = true;
        $isReading = $skill === 'READING';

        $format = $raw['format'] ?? null;
        if ($format !== null && $format !== self::FORMAT) {
            $this->issue('ERROR', 'unsupported_format', $at, ['format' => mb_substr($this->str($format), 0, 40)]);
            $importable = $convertible = false;
        }
        $declared = strtolower($this->str($raw['type'] ?? ''));
        if ($declared !== '' && $declared !== strtolower($skill)) {
            $this->issue('ERROR', 'skill_mismatch', $at, ['declared' => $this->str($raw['type']), 'skill' => $skill]);
            $importable = $convertible = false;
        }

        $number = is_numeric($raw['part_number'] ?? null) ? (int) $raw['part_number'] : 0;
        $maxPart = $isReading ? 3 : 4;
        if ($number < 1 || $number > $maxPart) {
            $this->issue('ERROR', 'part_number_invalid', "$at.part_number", ['value' => $number, 'max' => $maxPart]);
            $importable = false;
        }

        $title = $this->line($raw['title'] ?? '', 190);
        if ($title === '') {
            $title = 'Part '.max($number, 1);
            $this->issue('WARNING', 'title_missing', "$at.title");
        }
        $explanationHtml = $this->explanationHtml($raw['explanation'] ?? '', "$at.explanation");
        $explanations = $this->explanationsByNumber($raw['explanations'] ?? null);
        if ($this->str($raw['time'] ?? '') !== '') {
            $this->issue('INFO', 'time_ignored', "$at.time");
        }
        foreach (['isBasic', 'backgroundImageURL', 'locked', 'password'] as $f) {
            if (! empty($raw[$f])) {
                $this->issue('INFO', 'field_ignored', "$at.$f", ['field' => $f]);
            }
        }

        $audioId = null;
        if (! $isReading) {
            $given = $this->str($raw['audio_asset_id'] ?? '');
            if ($given !== '') {
                $ok = MediaAsset::query()->where('public_id', $given)->where('kind', MediaKind::AUDIO->value)->exists();
                $ok ? $audioId = $given : $this->issue('ERROR', 'audio_asset_not_found', "$at.audio_asset_id");
            }
            if ($audioId === null) {
                $this->issue('WARNING', 'audio_missing', "$at.audio_asset_id");
            }
            if ($this->str($raw['audio_url'] ?? '') !== '') {
                $this->issue('INFO', 'audio_url_ignored', "$at.audio_url");
            }
        }

        $body = null;
        $transcript = null;
        $groups = [];
        if ($convertible) {
            $text = $raw['passage'] ?? '';
            $text = is_array($text) ? implode("\n\n", array_map(fn ($x) => $this->str($x), $text)) : $this->str($text);
            if ($isReading) {
                $body = $this->buildBody($text, "$at.passage");
            } else {
                $transcript = $this->plain($text, 200000) ?: null;
            }

            $rawGroups = is_array($raw['groups'] ?? null) ? array_values($raw['groups']) : [];
            $headingNumbers = $this->headingNumbers($rawGroups);
            [$body, $letterFor] = $isReading && $body !== null ? $this->resolveParagraphs($body, $headingNumbers) : [$body, []];

            $first = null;
            $last = null;
            foreach ($rawGroups as $gi => $g) {
                $group = $this->convertGroup($i, $gi, is_array($g) ? $g : [], $skill, $overrides["$i.$gi"] ?? null, $letterFor, $explanations);
                $groups[] = $group;
                if ($group['reference_numbers']) {
                    $first = $first === null ? $group['reference_numbers']['first'] : min($first, $group['reference_numbers']['first']);
                    $last = $last === null ? $group['reference_numbers']['last'] : max($last, $group['reference_numbers']['last']);
                }
            }
            if ($first !== null && $first !== 1) {
                $this->issue('INFO', 'numbering_recomputed', $at, ['from_first' => $first, 'from_last' => $last]);
            }
            if ($isReading && $body === null && $text === '') {
                $this->issue('WARNING', 'passage_missing', "$at.passage");
            }
        }

        return [
            'index' => $i, 'importable' => $importable, 'part_number' => $number,
            'passage' => ['title' => $title, 'body' => $body, 'transcript' => $transcript, 'explanation_html' => $explanationHtml, 'audio_asset_id' => $audioId],
            'groups' => $groups, 'issues' => $this->issues,
        ];
    }

    // ---------------------------------------------------------------------------------------------------------
    // Passage and paragraph letters
    // ---------------------------------------------------------------------------------------------------------

    private function buildBody(string $text, string $path): ?string
    {
        if (trim($text) === '') {
            return null;
        }
        if (! preg_match('/<\/?[a-z][a-z0-9]*[^>]*>/i', $text)) {
            $paragraphs = preg_split('/\R\s*\R/', trim($text)) ?: [];
            $html = '';
            foreach ($paragraphs as $p) {
                $html .= '<p>'.str_replace(["\r\n", "\n", "\r"], '<br>', htmlspecialchars(trim($p), ENT_NOQUOTES, 'UTF-8')).'</p>';
            }

            return $html;
        }
        $this->noteHtml($text, QuestionBankService::BODY_TAGS, 'passage', $path);

        return HtmlSanitizer::clean($text, QuestionBankService::BODY_TAGS, QuestionBankService::BODY_ATTRIBUTES);
    }

    /** @return list<int> question numbers of the MATCHING_HEADER groups */
    private function headingNumbers(array $rawGroups): array
    {
        $out = [];
        foreach ($rawGroups as $g) {
            if (is_array($g) && strtoupper($this->str($g['type'] ?? '')) === 'MATCHING_HEADER') {
                foreach (is_array($g['questions'] ?? null) ? $g['questions'] : [] as $q) {
                    if (is_array($q) && is_numeric($q['number'] ?? null)) {
                        $out[] = (int) $q['number'];
                    }
                }
            }
        }

        return $out;
    }

    /**
     * Heading slots are marked `{n}` in the passage. Each marked paragraph gets a letter (its existing leading
     * <strong>X</strong>, else A, B, ... in order of appearance); markers are removed and a missing letter is prefixed.
     *
     * @param  list<int>  $numbers
     * @return array{0: string, 1: array<int, string>} [body, number => letter]
     */
    private function resolveParagraphs(string $body, array $numbers): array
    {
        if ($numbers === [] || ! preg_match('/\{\d+\}/', $body)) {
            return [$body, []];
        }
        $blocks = str_contains($body, '</p>') ? preg_split('#(?<=</p>)#i', $body, -1, PREG_SPLIT_NO_EMPTY) : [$body];
        $targetOf = [];
        foreach ($blocks as $idx => $b) {
            if (! preg_match_all('/\{(\d+)\}/', $b, $m)) {
                continue;
            }
            $empty = trim(strip_tags((string) preg_replace('/\{\d+\}/', '', $b))) === '';
            foreach ($m[1] as $n) {
                if (in_array((int) $n, $numbers, true)) {
                    $targetOf[(int) $n] = ($empty && isset($blocks[$idx + 1])) ? $idx + 1 : $idx;
                }
            }
        }
        $targets = array_values(array_unique($targetOf));
        sort($targets);
        $letterOfBlock = [];
        foreach ($targets as $k => $idx) {
            $existing = preg_match('#^\s*<p(?:\s[^>]*)?>\s*<strong>([A-Z])</strong>#', (string) preg_replace('/\{\d+\}/', '', $blocks[$idx]), $mm) ? $mm[1] : null;
            $letterOfBlock[$idx] = $existing ?? ($k < 26 ? chr(65 + $k) : null);
        }

        $out = '';
        foreach ($blocks as $idx => $b) {
            $clean = $b;
            foreach ($numbers as $n) {
                $clean = str_replace('{'.$n.'}', '', $clean);
            }
            if ($clean !== $b && trim(strip_tags($clean)) === '') {
                continue; // marker-only block
            }
            if (isset($letterOfBlock[$idx]) && $letterOfBlock[$idx] !== null && ! preg_match('#^\s*<p(?:\s[^>]*)?>\s*<strong>[A-Z]</strong>#', $clean)) {
                $clean = preg_replace('#^(\s*<p(?:\s[^>]*)?>)#', '$1<strong>'.$letterOfBlock[$idx].'</strong> ', $clean, 1, $count);
                if (! $count) {
                    $clean = '<p><strong>'.$letterOfBlock[$idx].'</strong> '.$clean.'</p>';
                }
            }
            $out .= trim($clean);
        }
        $letterFor = [];
        foreach ($targetOf as $n => $idx) {
            if (($letterOfBlock[$idx] ?? null) !== null) {
                $letterFor[$n] = $letterOfBlock[$idx];
            }
        }

        return [$out, $letterFor];
    }

    // ---------------------------------------------------------------------------------------------------------
    // Groups
    // ---------------------------------------------------------------------------------------------------------

    /** @param  array<int, string>  $letterFor */
    private function convertGroup(int $pi, int $gi, array $g, string $skill, ?string $override, array $letterFor, array $explanations = []): array
    {
        $gp = "parts.$pi.groups.$gi";
        $src = strtoupper(trim($this->str($g['type'] ?? '')));
        $base = [
            'index' => $gi, 'source_type' => $src, 'skipped' => true, 'detected_type' => null, 'question_type' => null,
            'alternatives' => [], 'title' => '', 'instruction' => '', 'payload' => [], 'questions' => [], 'reference_numbers' => null,
        ];
        $reading = $skill === 'READING';
        $instruction = $this->plain($g['instruction'] ?? '', 4000);

        $known = ['TFNG', 'YNNG', 'MCQ', 'DROPDOWN', 'MULTI', 'MATCH_TABLE', 'MATCHING_HEADER', 'DRAG_DROP', 'FILL_BLANKS'];
        if (! in_array($src, $known, true)) {
            $this->issue('ERROR', 'unknown_type', $gp, ['type' => mb_substr($src, 0, 40)]);

            return $base;
        }
        if (! $reading && in_array($src, ['TFNG', 'YNNG', 'MATCHING_HEADER'], true)) {
            $this->issue('ERROR', 'type_not_allowed_for_skill', $gp, ['type' => $src]);

            return $base;
        }

        $qs = $this->readQuestions($g);
        if ($qs === []) {
            $this->issue('ERROR', 'no_questions', $gp);

            return $base;
        }

        [$default, $alts] = $this->typesFor($src, $reading, $g, $instruction);
        $type = $default;
        if ($override !== null) {
            in_array($override, $alts, true) ? $type = $override : $this->issue('WARNING', 'type_override_invalid', $gp, ['type' => mb_substr($override, 0, 40)]);
        }
        $base['detected_type'] = $default;
        $base['alternatives'] = $alts;

        $errorsBefore = $this->errorCount();
        $built = match ($src) {
            'TFNG', 'YNNG' => $this->buildTriState($gp, $src, $qs, $instruction),
            'MCQ', 'DROPDOWN' => $this->buildChoice($gp, $g, $qs, $src === 'DROPDOWN'),
            'MULTI' => $this->buildMulti($gp, $g, $qs, $instruction),
            'MATCH_TABLE' => $this->buildMatchTable($gp, $g, $qs),
            'MATCHING_HEADER' => $this->buildHeadings($gp, $g, $qs, $instruction, $letterFor),
            'DRAG_DROP' => $this->buildCompletion($gp, $g, $qs, $instruction, true),
            'FILL_BLANKS' => $this->buildCompletion($gp, $g, $qs, $instruction, false),
        };
        if ($built === null) {
            return $base;
        }
        [$payload, $questions, $instruction] = $built;

        // Per-question explanations by reference number (not for choose-N, where one question spans several numbers).
        if ($explanations !== [] && $src !== 'MULTI' && count($questions) === count($qs)) {
            foreach ($qs as $k => $q) {
                if ($q['number'] !== null && isset($explanations[$q['number']])) {
                    $questions[$k]['explanation'] = ['en' => $explanations[$q['number']]];
                }
            }
        }

        // Number bookkeeping (reference numbers are advisory only).
        $numbers = $this->numbersOf($src, $qs, $questions);
        $first = $numbers[0] ?? null;
        $last = $numbers ? $numbers[count($numbers) - 1] : null;
        if ($numbers && $src !== 'MULTI' && $numbers !== range($first, $last)) {
            $this->issue('WARNING', 'numbers_not_contiguous', $gp, ['first' => $first, 'last' => $last]);
        }
        $label = self::LABELS[$type] ?? $type;

        // The title is the type label only: the player already shows the question range as the group heading.
        $group = array_merge($base, [
            'skipped' => false, 'question_type' => $type, 'title' => mb_substr($label, 0, 190),
            'instruction' => mb_substr($instruction, 0, 2000), 'payload' => $payload, 'questions' => $questions,
            'reference_numbers' => $first !== null ? ['first' => $first, 'last' => $last] : null,
        ]);

        // Safety net: the question bank's own validator (keys required), only when no specific error was found yet.
        if ($this->errorCount() === $errorsBefore) {
            try {
                $this->validator->validate(QuestionType::from($type), $payload, $questions, true);
            } catch (ValidationException $e) {
                foreach ($e->errors() as $key => $messages) {
                    foreach ($messages as $m) {
                        $this->issue('ERROR', 'validation_failed', "$gp.$key", ['message' => mb_substr($m, 0, 300)]);
                    }
                }
            }
        }

        return $group;
    }

    /** @return array{0: string, 1: list<string>} [default type, alternatives] */
    private function typesFor(string $src, bool $reading, array $g, string $instruction): array
    {
        switch ($src) {
            case 'TFNG':
                return ['TRUE_FALSE_NOT_GIVEN', ['TRUE_FALSE_NOT_GIVEN']];
            case 'YNNG':
                return ['YES_NO_NOT_GIVEN', ['YES_NO_NOT_GIVEN']];
            case 'MCQ':
            case 'DROPDOWN':
                return ['MULTIPLE_CHOICE_SINGLE', ['MULTIPLE_CHOICE_SINGLE']];
            case 'MULTI':
                return ['MULTIPLE_CHOICE_MULTI', ['MULTIPLE_CHOICE_MULTI']];
            case 'MATCH_TABLE':
                if (! $reading) {
                    return ['MATCHING', ['MATCHING']];
                }

                return [preg_match('/paragraph/i', $instruction) ? 'MATCHING_INFORMATION' : 'MATCHING_FEATURES', ['MATCHING_FEATURES', 'MATCHING_INFORMATION']];
            case 'MATCHING_HEADER':
                return ['MATCHING_HEADINGS', ['MATCHING_HEADINGS']];
            case 'DRAG_DROP':
                return ['SUMMARY_COMPLETION', ['SUMMARY_COMPLETION']];
            default: // FILL_BLANKS
                $paragraph = $this->str($g['paragraph'] ?? '');
                $structured = (bool) preg_match('/<(table|ul|ol|li)\b/i', $paragraph);
                $alts = ['SUMMARY_COMPLETION', 'NOTE_TABLE_FLOWCHART_COMPLETION', 'SENTENCE_COMPLETION'];
                if (! $reading) {
                    $alts[] = 'FORM_COMPLETION';
                }

                return [$structured ? 'NOTE_TABLE_FLOWCHART_COMPLETION' : 'SUMMARY_COMPLETION', $alts];
        }
    }

    /** @return list<array{pos: int, number: ?int, text: string, options: list<string>, answers: list<string>}> */
    private function readQuestions(array $g): array
    {
        $out = [];
        $list = is_array($g['questions'] ?? null) ? array_values($g['questions']) : [];
        foreach ($list as $k => $q) {
            if (! is_array($q)) {
                continue;
            }
            $options = [];
            foreach (is_array($q['options'] ?? null) ? $q['options'] : [] as $o) {
                $t = $this->line(is_array($o) ? ($o['text'] ?? $o['label'] ?? '') : $o, 500);
                if ($t !== '') {
                    $options[] = $t;
                }
            }
            $ans = $q['answer'] ?? $q['answers'] ?? [];
            $answers = [];
            foreach (is_array($ans) ? $ans : [$ans] as $a) {
                $t = $this->line($a, 500);
                if ($t !== '') {
                    $answers[] = $t;
                }
            }
            $out[] = [
                'pos' => $k, 'number' => is_numeric($q['number'] ?? null) ? (int) $q['number'] : null,
                'text' => $this->line($q['question'] ?? $q['text'] ?? '', 1000), 'options' => $options, 'answers' => $answers,
            ];
        }
        if ($out !== [] && count(array_filter($out, fn ($q) => $q['number'] === null)) === 0) {
            usort($out, fn ($a, $b) => $a['number'] <=> $b['number']);
        }

        return $out;
    }

    /** @return list<int> */
    private function numbersOf(string $src, array $qs, array $questions): array
    {
        $nums = array_values(array_filter(array_map(fn ($q) => $q['number'], $qs), fn ($n) => $n !== null));
        if ($src === 'MULTI' && $nums) {
            return range($nums[0], $nums[0] + max(count($questions), 1) - 1);
        }

        return $nums;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Per-type builders: each returns [payload, questions, instruction] or null (group skipped)
    // ---------------------------------------------------------------------------------------------------------

    private function buildTriState(string $gp, string $src, array $qs, string $instruction): array
    {
        $questions = [];
        foreach ($qs as $k => $q) {
            $at = "$gp.questions.$k";
            $text = $this->questionText($at, $q);
            $v = strtoupper((string) preg_replace('/[\s-]+/', '_', $q['answers'][0] ?? ''));
            $v = match (true) {
                in_array($v, ['NG', 'NOT_GIVEN', 'NOTGIVEN'], true) => 'NOT_GIVEN',
                $src === 'TFNG' && in_array($v, ['T', 'TRUE'], true) => 'TRUE',
                $src === 'TFNG' && in_array($v, ['F', 'FALSE'], true) => 'FALSE',
                $src === 'YNNG' && in_array($v, ['Y', 'YES'], true) => 'YES',
                $src === 'YNNG' && in_array($v, ['N', 'NO'], true) => 'NO',
                default => null,
            };
            if ($v === null) {
                $this->issue('ERROR', 'answer_invalid', $at);
            } elseif ($v === 'NOT_GIVEN') {
                $this->issue('INFO', 'tri_state_default_key', $at);
            }
            $questions[] = ['payload' => ['statement' => $text], 'answers' => $v === null ? [] : [['value' => $v]]];
        }

        return [[], $questions, $instruction];
    }

    private function buildChoice(string $gp, array $g, array $qs, bool $dropdown): ?array
    {
        $groupOptions = $this->strings($g['choices'] ?? []);
        $questions = [];
        foreach ($qs as $k => $q) {
            $at = "$gp.questions.$k";
            $opts = $this->buildOptions($q['options'] ?: $groupOptions);
            if ($opts === null || count($opts) < 2 || count($opts) > 8) {
                $this->issue('ERROR', 'options_invalid', $at, ['min' => 2, 'max' => 8, 'count' => count($q['options'] ?: $groupOptions)]);

                return null;
            }
            $text = $this->questionText($at, $q);
            $label = $q['answers'] ? $this->resolveOption($q['answers'][0], $opts) : null;
            $this->noteAnswer($at, $q['answers'], $label);
            $questions[] = [
                'payload' => ['prompt' => $text, 'options' => $this->publicOptions($opts)],
                'answers' => $label === null ? [] : [['value' => $label]],
            ];
        }
        if ($dropdown) {
            $this->issue('WARNING', 'dropdown_downgraded', $gp);
        }

        return [[], $questions, $this->instructionOnly($g)];
    }

    private function buildMulti(string $gp, array $g, array $qs, string $instruction): ?array
    {
        $q = $qs[0];
        $opts = $this->buildOptions($q['options'] ?: $this->strings($g['choices'] ?? []));
        $labels = [];
        $bad = false;
        foreach ($q['answers'] as $a) {
            $l = $opts ? $this->resolveOption($a, $opts) : null;
            $l === null ? $bad = true : $labels[$l] = true;
        }
        if ($opts === null || count($opts) < 3 || count($opts) > 10) {
            $this->issue('ERROR', 'options_invalid', "$gp.questions.0", ['min' => 3, 'max' => 10, 'count' => count($opts ?? [])]);

            return null;
        }
        if ($bad) {
            $this->issue('ERROR', 'answer_not_in_options', "$gp.questions.0");

            return null;
        }
        $order = array_flip(array_column($opts, 'label'));
        $labels = array_keys($labels);
        usort($labels, fn ($a, $b) => $order[$a] <=> $order[$b]);
        $select = count($labels);
        if ($select < 2 || $select >= count($opts)) {
            $this->issue('ERROR', 'select_count_invalid', "$gp.questions.0", ['select' => $select, 'options' => count($opts)]);

            return null;
        }
        $prompt = $q['text'];
        if ($prompt === '') {
            $prompt = mb_substr($this->firstLine($instruction), 0, 1000) ?: 'Choose the correct letters.';
            $this->issue('WARNING', 'prompt_derived', "$gp.questions.0");
        }
        $questions = array_map(fn ($l) => ['payload' => [], 'answers' => [['value' => $l]]], $labels);

        return [['prompt' => $prompt, 'options' => $this->publicOptions($opts), 'select_count' => $select], $questions, $instruction];
    }

    private function buildMatchTable(string $gp, array $g, array $qs): ?array
    {
        $legendHtml = $this->str($g['imgContent'] ?? '');
        if ($legendHtml !== '' && preg_match('/<img\b|style=/i', $legendHtml)) {
            $this->issue('WARNING', 'html_downgraded', $gp, ['location' => 'legend', 'tags' => 'img/style']);
        }
        $legend = [];
        $heading = null;
        foreach (explode("\n", $this->plain($legendHtml, 20000)) as $line) {
            if (preg_match('/^([A-Za-z])\s*[.)]?\s+(\S.*)$/', trim($line), $m)) {
                $legend[strtoupper($m[1])] = mb_substr(trim($m[2]), 0, 500);
            } elseif ($heading === null && $legend === [] && trim($line) !== '') {
                // Title above the list (e.g. "List of Researchers").
                $heading = mb_substr(trim($line), 0, 60);
            }
        }
        $opts = [];
        $missing = [];
        $choices = $this->strings($g['choices'] ?? []);
        $letters = [];
        foreach ($choices as $c) {
            if (preg_match('/^([A-Za-z])\b\s*[.)]?\s*(.*)$/', $c, $m)) {
                $letters[strtoupper($m[1])] = trim($m[2]);
            }
        }
        $labels = $letters ? array_keys($letters) : array_keys($legend);
        foreach ($labels as $l) {
            $text = $legend[$l] ?? ($letters[$l] ?? '');
            if ($text === '') {
                $text = "Option $l";
                $missing[] = $l;
            }
            $opts[] = ['label' => $l, 'text' => $text, 'raw' => $l];
        }
        if (count($opts) < 2 || count($opts) > 26) {
            $this->issue('ERROR', 'options_invalid', $gp, ['min' => 2, 'max' => 26, 'count' => count($opts)]);

            return null;
        }
        if ($missing) {
            $this->issue('WARNING', 'legend_missing', $gp, ['labels' => implode(',', $missing)]);
        }
        $questions = [];
        foreach ($qs as $k => $q) {
            $at = "$gp.questions.$k";
            $label = null;
            if ($q['answers'] && preg_match('/^([A-Za-z])\b/', $q['answers'][0], $m)) {
                $label = isset($letters[strtoupper($m[1])]) || isset($legend[strtoupper($m[1])]) ? strtoupper($m[1]) : null;
            }
            $this->noteAnswer($at, $q['answers'], $label);
            $questions[] = ['payload' => ['prompt' => $this->questionText($at, $q)], 'answers' => $label === null ? [] : [['value' => $label]]];
        }

        $payload = ['options' => $this->publicOptions($opts), 'options_reusable' => true, 'display' => 'TABLE'];
        if ($heading !== null) {
            $payload['options_heading'] = $heading;
        }

        return [$payload, $questions, $this->instructionOnly($g)];
    }

    private function buildHeadings(string $gp, array $g, array $qs, string $instruction, array $letterFor): ?array
    {
        $choices = $this->strings($g['choices'] ?? []);
        $legendRe = '/^(?:[ivxlcdm]{1,6}|[a-h])\s*[.)]\s+\S/i';
        if ($choices === []) {
            [$instruction, $choices] = $this->extractLegend($instruction, $legendRe);
        }
        $opts = $this->buildOptions($choices);
        if ($opts === null || count($opts) < 2 || count($opts) > 26) {
            $this->issue('ERROR', 'options_invalid', $gp, ['min' => 2, 'max' => 26, 'count' => count($choices)]);

            return null;
        }
        $questions = [];
        foreach ($qs as $k => $q) {
            $at = "$gp.questions.$k";
            $letter = $q['number'] !== null ? ($letterFor[$q['number']] ?? null) : null;
            $payload = ['prompt' => $letter !== null ? "Paragraph $letter" : 'Question '.($q['number'] ?? $k + 1)];
            if ($letter !== null) {
                $payload['paragraph'] = $letter;
            } else {
                $this->issue('WARNING', 'paragraph_unresolved', $at, ['n' => $q['number']]);
            }
            $label = $q['answers'] ? $this->resolveOption($q['answers'][0], $opts) : null;
            $this->noteAnswer($at, $q['answers'], $label);
            $questions[] = ['payload' => $payload, 'answers' => $label === null ? [] : [['value' => $label]]];
        }

        return [['options' => $this->publicOptions($opts), 'options_reusable' => false], $questions, $instruction];
    }

    private function buildCompletion(string $gp, array $g, array $qs, string $instruction, bool $bank): ?array
    {
        $opts = null;
        if ($bank) {
            $choices = $this->strings($g['choices'] ?? []);
            if ($choices === []) {
                [$instruction, $choices] = $this->extractLegend($instruction, '/^[A-Za-z]\s*[.)]\s+\S/');
            }
            $opts = $this->buildOptions($choices);
            if ($opts === null || count($opts) < 2 || count($opts) > 30) {
                $this->issue('ERROR', 'options_invalid', $gp, ['min' => 2, 'max' => 30, 'count' => count($choices)]);

                return null;
            }
        }

        // Positions: question number (or 1-based position when unnumbered) -> k.
        $posOf = [];
        foreach ($qs as $k => $q) {
            $posOf[$q['number'] ?? $k + 1] = $k + 1;
        }
        $template = null;
        $paragraph = $this->str($g['paragraph'] ?? '');
        if (trim($paragraph) !== '') {
            $this->noteHtml($paragraph, QuestionPayloadValidator::TEMPLATE_TAGS, 'group', $gp);
            $html = preg_match('/<\/?[a-z][a-z0-9]*[^>]*>/i', $paragraph)
                ? HtmlSanitizer::clean($paragraph, QuestionPayloadValidator::TEMPLATE_TAGS, QuestionPayloadValidator::TEMPLATE_ATTRIBUTES)
                : trim($paragraph);
            $used = [];
            $template = preg_replace_callback('/\{(\d+)\}/', function ($m) use ($posOf, &$used, $gp) {
                $n = (int) $m[1];
                if (! isset($posOf[$n]) || isset($used[$n])) {
                    $this->issue('WARNING', 'placeholder_orphan', $gp, ['number' => $n]);

                    return '';
                }
                $used[$n] = true;

                return '[['.$posOf[$n].']]';
            }, (string) $html);
            foreach ($qs as $k => $q) {
                if (! isset($used[$q['number'] ?? $k + 1])) {
                    $this->issue('ERROR', 'placeholder_missing', "$gp.questions.$k", ['number' => $q['number'] ?? $k + 1]);
                }
            }
            if (mb_strlen((string) $template) > 20000) {
                $this->issue('ERROR', 'template_too_long', $gp, ['max' => 20000]);

                return null;
            }
        } elseif (count(array_filter($qs, fn ($q) => $q['text'] === '')) > 0) {
            $this->issue('ERROR', 'template_missing', $gp);

            return null;
        }

        $questions = [];
        $longest = 1;
        foreach ($qs as $k => $q) {
            $at = "$gp.questions.$k";
            $payload = $template === null ? ['prompt' => $q['text']] : [];
            if ($bank) {
                $label = $q['answers'] ? $this->resolveOption($q['answers'][0], $opts) : null;
                $this->noteAnswer($at, $q['answers'], $label);
                $answers = $label === null ? [] : [['value' => $label]];
            } else {
                $answers = array_map(fn ($a) => ['value' => $a], $q['answers']);
                foreach ($q['answers'] as $a) {
                    $longest = max($longest, count(preg_split('/\s+/u', trim($a)) ?: []));
                }
            }
            $questions[] = ['payload' => $payload, 'answers' => $answers];
        }

        $group = [];
        if ($bank) {
            $group['word_bank'] = $this->publicOptions($opts);
        } else {
            $max = $this->maxWords($instruction);
            if ($max === null) {
                $max = min(10, $longest);
                $this->issue('WARNING', 'max_words_inferred', $gp, ['max' => $max]);
            }
            $group['max_words'] = $max;
        }
        if ($template !== null) {
            $group['template'] = $template;
        }

        return [$group, $questions, $instruction];
    }

    // ---------------------------------------------------------------------------------------------------------
    // Option helpers
    // ---------------------------------------------------------------------------------------------------------

    /**
     * Labels come from the strings when ALL of them start with a unique "x." / "x)" label, else A, B, C by position.
     *
     * @param  list<string>  $strings
     * @return list<array{label: string, text: string, raw: string}>|null
     */
    private function buildOptions(array $strings): ?array
    {
        if ($strings === []) {
            return [];
        }
        $labelled = [];
        $seen = [];
        foreach ($strings as $s) {
            if (! preg_match('/^([A-Za-z0-9]{1,4})\s*[.)]\s+(\S.*)$/u', $s, $m) || isset($seen[strtoupper($m[1])])) {
                $labelled = [];
                break;
            }
            $seen[strtoupper($m[1])] = true;
            $labelled[] = ['label' => $m[1], 'text' => mb_substr(trim($m[2]), 0, 500), 'raw' => $s];
        }
        if ($labelled) {
            return $labelled;
        }
        if (count($strings) > 26) {
            return null;
        }
        $out = [];
        foreach ($strings as $k => $s) {
            $out[] = ['label' => chr(65 + $k), 'text' => $s, 'raw' => $s];
        }

        return $out;
    }

    /** @param  list<array{label: string, text: string, raw: string}>  $opts */
    private function resolveOption(string $answer, array $opts): ?string
    {
        $a = mb_strtolower(trim($answer));
        foreach ($opts as $o) {
            if ($a === mb_strtolower($o['text']) || $a === mb_strtolower($o['raw'])) {
                return $o['label'];
            }
        }
        if (preg_match('/^([A-Za-z0-9]{1,4})\s*[.)]?$/', trim($answer), $m)) {
            foreach ($opts as $o) {
                if (strcasecmp($o['label'], $m[1]) === 0) {
                    return $o['label'];
                }
            }
        }
        if (preg_match('/^([A-Za-z0-9]{1,4})\s*[.)]\s+(.+)$/u', trim($answer), $m)) {
            foreach ($opts as $o) {
                if (strcasecmp($o['label'], $m[1]) === 0 && mb_strtolower(trim($m[2])) === mb_strtolower($o['text'])) {
                    return $o['label'];
                }
            }
        }

        return null;
    }

    private function noteAnswer(string $at, array $answers, ?string $resolved): void
    {
        if ($resolved === null) {
            $this->issue('ERROR', $answers === [] ? 'answer_invalid' : 'answer_not_in_options', $at);
        }
    }

    /** @return list<array{label: string, text: string}> */
    private function publicOptions(array $opts): array
    {
        return array_map(fn ($o) => ['label' => $o['label'], 'text' => $o['text']], $opts);
    }

    private function questionText(string $at, array $q): string
    {
        if ($q['text'] !== '') {
            return $q['text'];
        }
        $n = $q['number'] ?? $q['pos'] + 1;
        $this->issue('WARNING', 'question_text_missing', $at, ['number' => $n]);

        return "Question $n";
    }

    private function instructionOnly(array $g): string
    {
        return $this->plain($g['instruction'] ?? '', 4000);
    }

    /** @return array{0: string, 1: list<string>} [instruction without legend lines, legend lines] */
    private function extractLegend(string $instruction, string $regex): array
    {
        $keep = [];
        $legend = [];
        foreach (explode("\n", $instruction) as $line) {
            preg_match($regex, trim($line)) ? $legend[] = trim($line) : $keep[] = $line;
        }

        return [trim(implode("\n", $keep)), $legend];
    }

    private function maxWords(string $instruction): ?int
    {
        $words = ['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, '1' => 1, '2' => 2, '3' => 3, '4' => 4, '5' => 5];
        if (preg_match('/\b(one|two|three|four|five|[1-5])\s+words?\b/i', $instruction, $m)) {
            return $words[strtolower($m[1])];
        }

        return null;
    }

    /** Rich answer explanation of the whole part: sanitised with the completion-template allow-list (tables, lists, bold). */
    private function explanationHtml(mixed $raw, string $path): ?string
    {
        $text = $this->str($raw);
        if (trim($text) === '') {
            return null;
        }
        if (! preg_match('/<\/?[a-z][a-z0-9]*[^>]*>/i', $text)) {
            $text = '<p>'.str_replace(["\r\n", "\n", "\r"], '<br>', htmlspecialchars(trim($text), ENT_NOQUOTES, 'UTF-8')).'</p>';
        }
        $this->noteHtml($text, QuestionPayloadValidator::TEMPLATE_TAGS, 'explanation', $path);

        return HtmlSanitizer::clean($text, QuestionPayloadValidator::TEMPLATE_TAGS, QuestionPayloadValidator::TEMPLATE_ATTRIBUTES);
    }

    /** @return array<int, string> question number => plain text (max 2000); accepts {"3": "..."} or [{number, text|explanation}] */
    private function explanationsByNumber(mixed $raw): array
    {
        $out = [];
        foreach (is_array($raw) ? $raw : [] as $k => $v) {
            $n = $k;
            if (is_array($v)) {
                $n = $v['number'] ?? null;
                $v = $v['text'] ?? $v['explanation'] ?? '';
            }
            $text = $this->plain($v, 2000);
            if (is_numeric($n) && $text !== '') {
                $out[(int) $n] = $text;
            }
        }

        return $out;
    }

    private function firstLine(string $text): string
    {
        return trim(explode("\n", trim($text))[0] ?? '');
    }

    // ---------------------------------------------------------------------------------------------------------
    // Text and issue helpers
    // ---------------------------------------------------------------------------------------------------------

    private function str(mixed $v): string
    {
        return is_scalar($v) ? (string) $v : '';
    }

    /** @return list<string> */
    private function strings(mixed $v): array
    {
        $out = [];
        foreach (is_array($v) ? $v : [] as $x) {
            $t = $this->line(is_array($x) ? ($x['text'] ?? '') : $x, 500);
            if ($t !== '') {
                $out[] = $t;
            }
        }

        return $out;
    }

    /** HTML or text to plain text; block-level ends become newlines. */
    private function plain(mixed $v, int $max): string
    {
        $s = $this->str($v);
        $s = (string) preg_replace('#<\s*(br|/p|/div|/li|/tr|/h[1-6])\b[^>]*>#i', "\n", $s);
        $s = (string) preg_replace('#</t[dh]\s*>#i', ' ', $s);
        $s = html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $s = (string) preg_replace('/[ \t\x{00A0}]+/u', ' ', $s);
        $s = (string) preg_replace('/\s*\R\s*/u', "\n", $s);

        return mb_substr(trim($s), 0, $max);
    }

    private function line(mixed $v, int $max): string
    {
        return mb_substr(trim((string) preg_replace('/\s+/u', ' ', $this->plain($v, $max * 2))), 0, $max);
    }

    private function noteHtml(string $html, array $allowed, string $location, string $path): void
    {
        $images = preg_match_all('/<img\b/i', $html);
        if ($images) {
            $this->issue('WARNING', 'image_dropped', $path, ['count' => $images, 'location' => $location]);
        }
        if (preg_match_all('/<\/?([a-z][a-z0-9]*)/i', $html, $m)) {
            $bad = array_values(array_unique(array_filter(array_map('strtolower', $m[1]), fn ($t) => $t !== 'img' && ! in_array($t, $allowed, true))));
            if ($bad) {
                $this->issue('WARNING', 'html_downgraded', $path, ['location' => $location, 'tags' => implode(',', array_slice($bad, 0, 8))]);
            }
        }
    }

    private function errorCount(): int
    {
        return count(array_filter($this->issues, fn ($i) => $i['severity'] === 'ERROR'));
    }

    private function issue(string $severity, string $code, string $path, array $params = []): void
    {
        $this->issues[] = $this->makeIssue($severity, $code, $path, $params);
    }

    private function makeIssue(string $severity, string $code, string $path, array $params): array
    {
        $message = self::MESSAGES[$code] ?? $code;
        foreach ($params as $k => $v) {
            $message = str_replace('{'.$k.'}', is_scalar($v) ? (string) $v : '', $message);
        }

        return ['severity' => $severity, 'code' => $code, 'path' => $path, 'params' => $params, 'message' => $message];
    }

    // =========================================================================================================
    // commit
    // =========================================================================================================

    /** @return array<string, mixed> ImportResult */
    public function commit(array $data, User $actor, ?Request $request = null): array
    {
        $skill = $data['skill'];
        $module = $data['module'] ?? 'BOTH';
        $dry = (bool) ($data['dry_run'] ?? false);
        $target = $data['target'] ?? [];
        $mode = $target['mode'] ?? 'bank';
        $parts = array_values($data['parts']);

        $this->assertParts($skill, $parts);
        $sources = [];
        foreach ($parts as $i => $part) {
            $sources[$i] = 'import:'.$this->hashPart($skill, $part);
        }
        if (! ($data['allow_duplicate'] ?? false)) {
            $this->assertNoDuplicates($skill, $parts, $sources);
        }

        $targetSet = null;
        $targetVersion = null;
        if ($mode === 'existing_version') {
            $targetSet = ExamSet::query()->where('public_id', $target['set_id'])->firstOrFail();
            $targetVersion = $this->exams->findVersion($targetSet, (int) $target['version']);
            $this->exams->assertDraft($targetVersion);
            if ($targetSet->skill !== null && $targetSet->skill->value !== $skill) {
                throw ValidationException::withMessages(['target.set_id' => ["The exam set is a {$targetSet->skill->value} set."]]);
            }
        }

        $level = DB::transactionLevel();
        DB::beginTransaction();
        try {
            $created = [];
            $questionCount = 0;
            foreach ($parts as $i => $part) {
                $created[$i] = $this->createPart($i, $skill, $module, $part, $sources[$i], $actor, $request, (bool) ($data['mark_ready'] ?? false));
                $questionCount += $created[$i]['questions'];
            }

            $set = null;
            $versionNo = null;
            if ($mode !== 'bank') {
                $order = array_keys($parts);
                usort($order, fn ($a, $b) => $parts[$a]['part_number'] <=> $parts[$b]['part_number']);
                $newParts = array_map(fn ($i) => [
                    'label' => 'Part '.$parts[$i]['part_number'], 'passage_id' => $created[$i]['passage']->public_id,
                    'items' => array_map(fn ($gid) => ['question_group_id' => $gid], $created[$i]['group_ids']),
                ], $order);

                if ($mode === 'new_set') {
                    $set = $this->exams->createSet([
                        'title' => $this->setTitle($target['title'] ?? null, $skill, $parts),
                        'kind' => count($parts) > 1 ? ExamMode::SKILL_TEST->value : ExamMode::PART_TEST->value,
                        'skill' => $skill, 'module' => $module,
                    ], $actor, $request);
                    $version = $this->exams->findVersion($set, 1);
                    $sections = [['skill' => $skill, 'title' => ucfirst(strtolower($skill)), 'parts' => $newParts]];
                } else {
                    $set = $targetSet;
                    $version = $targetVersion;
                    $sections = $this->appendToSections($version, $skill, $newParts);
                }
                $this->exams->updateVersion($set, $version, ['sections' => $sections], $actor, $request);
                $versionNo = $version->version;
            }

            $dry ? DB::rollBack() : DB::commit();
        } catch (\Throwable $e) {
            while (DB::transactionLevel() > $level) {
                DB::rollBack();
            }

            throw $e;
        }

        $counts = [
            'passages' => count($parts),
            'groups' => array_sum(array_map(fn ($c) => count($c['group_ids']), $created)),
            'questions' => $questionCount,
        ];
        if (! $dry) {
            AuditLogger::record('exam_import.committed', $actor, $request, [
                'skill' => $skill, 'target' => $mode, 'counts' => $counts, 'sources' => array_values($sources),
                'allow_duplicate' => (bool) ($data['allow_duplicate'] ?? false),
            ]);
        }

        return [
            'dry_run' => $dry,
            'created' => $counts,
            'passages' => $dry ? [] : array_map(fn ($i) => [
                'id' => $created[$i]['passage']->public_id, 'part_number' => $parts[$i]['part_number'],
                'title' => $created[$i]['passage']->title, 'group_ids' => $created[$i]['group_ids'],
            ], array_keys($parts)),
            'exam_set' => ($set && ! $dry) ? ['id' => $set->public_id, 'slug' => $set->slug, 'title' => $set->title, 'version' => $versionNo] : null,
        ];
    }

    private function assertParts(string $skill, array $parts): void
    {
        $max = $skill === 'READING' ? 3 : 4;
        $errors = [];
        $seen = [];
        foreach ($parts as $i => $part) {
            $n = (int) $part['part_number'];
            if ($n > $max) {
                $errors["parts.$i.part_number"][] = "A $skill part number is 1 to $max.";
            }
            if (isset($seen[$n])) {
                $errors["parts.$i.part_number"][] = "part_number $n is used twice.";
            }
            $seen[$n] = true;
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function assertNoDuplicates(string $skill, array $parts, array $sources): void
    {
        $existing = Passage::query()->where('skill', $skill)->whereIn('source', array_values($sources))->get()->keyBy('source');
        $dups = [];
        $seen = [];
        foreach ($parts as $i => $part) {
            $hit = $existing[$sources[$i]] ?? null;
            if ($hit !== null || isset($seen[$sources[$i]])) {
                $dups[] = ['part_number' => $part['part_number'], 'passage_id' => $hit?->public_id, 'title' => $hit?->title ?? $part['passage']['title']];
            }
            $seen[$sources[$i]] = true;
        }
        if ($dups) {
            throw ApiProblemException::conflict('import_duplicate', 'This content was already imported. Send allow_duplicate to import it again.', ['data' => ['duplicates' => $dups]]);
        }
    }

    /** @return array{passage: Passage, group_ids: list<string>, questions: int} */
    private function createPart(int $i, string $skill, string $module, array $part, string $source, User $actor, ?Request $request, bool $ready = false): array
    {
        $listening = $skill === 'LISTENING';
        $p = $part['passage'];
        // mark_ready: the bank validates READY strictly; any gap is a 422 (prefixed path) and the transaction rolls back.
        $status = $ready ? 'READY' : 'DRAFT';
        try {
            $passage = $this->bank->createPassage([
                'skill' => $skill, 'module' => $module, 'title' => $p['title'],
                'body' => $listening ? null : ($p['body'] ?? null), 'transcript' => $listening ? ($p['transcript'] ?? null) : null,
                'explanation_html' => $p['explanation_html'] ?? null,
                'audio_asset_id' => $p['audio_asset_id'] ?? null, 'status' => $status, 'source' => $source, 'confirm_original' => true,
            ], $actor, $request);
        } catch (ValidationException $e) {
            throw ValidationException::withMessages($this->prefix($e->errors(), "parts.$i.passage"));
        }

        $ids = [];
        $questions = 0;
        foreach ($part['groups'] as $j => $g) {
            try {
                $group = $this->bank->createGroup([
                    'skill' => $skill, 'module' => $module, 'question_type' => $g['question_type'], 'passage_id' => $passage->public_id,
                    'title' => $g['title'], 'instruction' => $g['instruction'] ?? null, 'payload' => $g['payload'],
                    'questions' => $g['questions'], 'status' => $status, 'source' => $source, 'confirm_original' => true,
                ], $actor, $request);
            } catch (ValidationException $e) {
                throw ValidationException::withMessages($this->prefix($e->errors(), "parts.$i.groups.$j"));
            }
            $ids[] = $group->public_id;
            $questions += $group->questions->count();
        }

        return ['passage' => $passage, 'group_ids' => $ids, 'questions' => $questions];
    }

    /** @return array<string, list<string>> */
    private function prefix(array $errors, string $prefix): array
    {
        $out = [];
        foreach ($errors as $key => $messages) {
            $out["$prefix.$key"] = $messages;
        }

        return $out;
    }

    private function setTitle(?string $given, string $skill, array $parts): string
    {
        $title = trim(strip_tags((string) $given));
        if ($title === '' && count($parts) === 1) {
            $title = trim(strip_tags($parts[0]['passage']['title']));
        }
        if (mb_strlen($title) < 3) {
            $title = ucfirst(strtolower($skill)).' import '.now()->format('Y-m-d H:i');
        }

        return mb_substr($title, 0, 190);
    }

    /** @return list<array<string, mixed>> the version composition with the new parts appended to the section of this skill */
    private function appendToSections($version, string $skill, array $newParts): array
    {
        $this->exams->loadComposition($version);
        $sections = [];
        foreach ($version->sections as $s) {
            $sections[] = [
                'skill' => $s->skill->value, 'title' => $s->title, 'config' => $s->config,
                'parts' => $s->parts->map(fn ($p) => [
                    'label' => $p->label, 'passage_id' => $p->passage?->public_id, 'instruction' => $p->instruction,
                    'items' => $p->items->map(fn ($it) => ['question_group_id' => $it->group->public_id])->all(),
                ])->all(),
            ];
        }
        foreach ($sections as &$s) {
            if ($s['skill'] === $skill) {
                $s['parts'] = array_merge($s['parts'], $newParts);

                return $sections;
            }
        }
        unset($s);
        $sections[] = ['skill' => $skill, 'title' => ucfirst(strtolower($skill)), 'parts' => $newParts];

        return $sections;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Idempotency hash
    // ---------------------------------------------------------------------------------------------------------

    /** sha256 of the canonical content of a part (passage text, groups, questions, keys); never the audio asset id. */
    private function hashPart(string $skill, array $part): string
    {
        $p = $part['passage'];
        $doc = [
            'skill' => $skill,
            'passage' => ['title' => (string) ($p['title'] ?? ''), 'body' => (string) ($p['body'] ?? ''), 'transcript' => (string) ($p['transcript'] ?? '')],
            'groups' => array_map(fn ($g) => [
                'question_type' => $g['question_type'], 'title' => (string) ($g['title'] ?? ''), 'instruction' => (string) ($g['instruction'] ?? ''),
                'payload' => $g['payload'] ?? [],
                'questions' => array_map(fn ($q) => [
                    'payload' => $q['payload'] ?? [], 'answers' => array_map(fn ($a) => (string) ($a['value'] ?? ''), $q['answers'] ?? []),
                ], $g['questions'] ?? []),
            ], $part['groups']),
        ];

        return hash('sha256', json_encode($this->canonical($doc), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    private function canonical(mixed $v): mixed
    {
        if (! is_array($v)) {
            return $v;
        }
        $v = array_map(fn ($x) => $this->canonical($x), $v);
        if (! array_is_list($v)) {
            ksort($v);
        }

        return $v;
    }
}
