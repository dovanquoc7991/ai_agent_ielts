<?php

namespace App\Services\QuestionBank;

use App\Enums\MediaKind;
use App\Enums\QuestionType;
use App\Models\MediaAsset;
use App\Models\QuestionGroup;
use App\Support\HtmlSanitizer;
use Illuminate\Validation\ValidationException;

/**
 * Validates and normalizes question payloads, one method per question-type FAMILY (not per type).
 *
 * Rules: the payload shape is a strict whitelist (unknown keys are rejected, so no field can carry an answer key);
 * answer keys travel only in `answers` and end up only in question_answers; `schema_version` is stamped on every
 * payload. $complete = false checks structure only (drafts); $complete = true also requires keys, counts and
 * template placeholders (status READY, publish).
 *
 * Input questions: list of ['payload' => array, 'answers' => list<['value' => string, 'is_primary' => ?bool]>].
 * Output: ['payload' => array, 'questions' => list<['payload' => array, 'answers' => list<row>]>]
 * where a row is ['value', 'normalized', 'position', 'is_primary'].
 */
class QuestionPayloadValidator
{
    public const SCHEMA_VERSION = 1;

    /** @var array<string, list<string>> */
    private array $errors = [];

    /**
     * @param  list<array<string, mixed>>  $questions
     * @return array{payload: array<string, mixed>, questions: list<array<string, mixed>>}
     *
     * @throws ValidationException
     */
    public function validate(QuestionType $type, array $payload, array $questions, bool $complete): array
    {
        $this->errors = [];
        $out = match ($type->family()) {
            QuestionType::FAMILY_CHOICE_SINGLE => $this->choiceSingle($payload, $questions, $complete),
            QuestionType::FAMILY_CHOICE_MULTI => $this->choiceMulti($payload, $questions, $complete),
            QuestionType::FAMILY_TRI_STATE => $this->triState($type, $payload, $questions, $complete),
            QuestionType::FAMILY_MATCHING => $this->matching($type, $payload, $questions, $complete),
            QuestionType::FAMILY_COMPLETION => $this->completion($payload, $questions, $complete),
            QuestionType::FAMILY_DIAGRAM => $this->diagram($payload, $questions, $complete),
            QuestionType::FAMILY_WRITING => $this->writing($type, $payload, $questions, $complete),
            QuestionType::FAMILY_SPEAKING => $this->speaking($type, $payload, $questions, $complete),
        };
        if ($this->errors) {
            throw ValidationException::withMessages($this->errors);
        }

        return $out;
    }

    /**
     * Publish-time re-check of a stored group (always complete). Returns human-readable issues, empty when valid.
     *
     * @return list<string>
     */
    public function issuesFor(QuestionGroup $group): array
    {
        $group->loadMissing('questions.answers');
        $questions = $group->questions->map(fn ($q) => [
            'payload' => $q->payload ?? [],
            'answers' => $q->answers->map(fn ($a) => ['value' => $a->value, 'is_primary' => $a->is_primary])->all(),
        ])->all();

        try {
            $this->validate($group->question_type, $group->payload ?? [], $questions, true);
        } catch (ValidationException $e) {
            $messages = [];
            foreach ($e->errors() as $path => $list) {
                $prefix = preg_match('/^questions\.(\d+)/', $path, $m) ? 'Question '.($m[1] + 1).': ' : '';
                foreach ($list as $message) {
                    $messages[] = $prefix.$message;
                }
            }

            return $messages;
        }

        return [];
    }

    // ---------------------------------------------------------------------------------------------------------
    // Families
    // ---------------------------------------------------------------------------------------------------------

    private function choiceSingle(array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version'], 'payload');
        $this->version($payload, 'payload');
        $out = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version', 'prompt', 'options'], $p);
            $this->version($raw, $p);
            $prompt = $this->text($raw, 'prompt', $p, true, 1000);
            $options = $this->options($raw['options'] ?? null, "$p.options", 2, 8);
            $answers = $this->labelAnswers($q, $i, $options, $complete, 1);
            $out[] = ['payload' => $this->stamp(['prompt' => $prompt, 'options' => $options]), 'answers' => $answers];
        }

        return ['payload' => $this->stamp([]), 'questions' => $out];
    }

    private function choiceMulti(array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version', 'prompt', 'options', 'select_count'], 'payload');
        $this->version($payload, 'payload');
        $prompt = $this->text($payload, 'prompt', 'payload', true, 1000);
        $options = $this->options($payload['options'] ?? null, 'payload.options', 3, 10);
        $select = $this->int($payload, 'select_count', 'payload', true, 2, 9);
        if ($select !== null && $options !== [] && $select >= count($options)) {
            $this->err('payload.select_count', 'select_count must be smaller than the number of options.');
        }
        if ($select !== null && (count($questions) > $select || ($complete && count($questions) !== $select))) {
            $this->err('questions', "A choose-$select group needs exactly $select questions (one numbered slot per answer).");
        }

        $out = [];
        $seen = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version'], $p);
            $this->version($raw, $p);
            $answers = $this->labelAnswers($q, $i, $options, $complete, 1);
            foreach ($answers as $a) {
                if (isset($seen[$a['normalized']])) {
                    $this->err("questions.$i.answers", "Option {$a['value']} is already the answer of another question in this group.");
                }
                $seen[$a['normalized']] = true;
            }
            $out[] = ['payload' => $this->stamp([]), 'answers' => $answers];
        }

        return ['payload' => $this->stamp(['prompt' => $prompt, 'options' => $options, 'select_count' => $select]), 'questions' => $out];
    }

    private function triState(QuestionType $type, array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version'], 'payload');
        $this->version($payload, 'payload');
        $allowed = $type === QuestionType::YES_NO_NOT_GIVEN ? ['YES', 'NO', 'NOT_GIVEN'] : ['TRUE', 'FALSE', 'NOT_GIVEN'];
        $out = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version', 'statement'], $p);
            $this->version($raw, $p);
            $statement = $this->text($raw, 'statement', $p, true, 1000);

            $rows = [];
            foreach ($this->rawAnswers($q, $i, $complete, 1) as $a) {
                $value = strtoupper((string) preg_replace('/[\s-]+/', '_', trim($a['value'])));
                if (! in_array($value, $allowed, true)) {
                    $this->err("questions.$i.answers", 'The answer must be one of '.implode(', ', $allowed).'.');

                    continue;
                }
                $rows[] = ['value' => $value, 'normalized' => $value, 'position' => 1, 'is_primary' => true];
            }
            $out[] = ['payload' => $this->stamp(['statement' => $statement]), 'answers' => $rows];
        }

        return ['payload' => $this->stamp([]), 'questions' => $out];
    }

    private function matching(QuestionType $type, array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version', 'options', 'options_reusable', 'items_heading', 'options_heading', 'display'], 'payload');
        $this->version($payload, 'payload');
        $options = $this->options($payload['options'] ?? null, 'payload.options', 2, 26);
        $reusable = $this->bool($payload, 'options_reusable', 'payload', true);
        // Optional column headings shown above the stems and above the option chips.
        $itemsHeading = $this->text($payload, 'items_heading', 'payload', false, 60);
        $optionsHeading = $this->text($payload, 'options_heading', 'payload', false, 60);
        // Optional presentation hint: TABLE = statements as rows with one radio column per option; DRAG = default.
        $display = $payload['display'] ?? null;
        if ($display !== null && ! in_array($display, ['TABLE', 'DRAG'], true)) {
            $this->err('payload.display', 'The display field must be TABLE or DRAG.');
            $display = null;
        }

        $out = [];
        $seen = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $paragraphTypes = [QuestionType::MATCHING_HEADINGS, QuestionType::MATCHING_INFORMATION];
            $this->only($raw, in_array($type, $paragraphTypes, true) ? ['schema_version', 'prompt', 'paragraph'] : ['schema_version', 'prompt'], $p);
            $this->version($raw, $p);
            $prompt = $this->text($raw, 'prompt', $p, true, 1000);
            // Optional paragraph reference (one letter A-Z) the player uses to place the slot at that passage paragraph.
            $paragraph = $this->text($raw, 'paragraph', $p, false, 1);
            if ($paragraph !== null && ! preg_match('/^[A-Z]$/', $paragraph)) {
                $this->err("$p.paragraph", 'The paragraph field is a single capital letter A-Z.');
                $paragraph = null;
            }
            $answers = $this->labelAnswers($q, $i, $options, $complete, 1);
            foreach ($answers as $a) {
                if (! $reusable && isset($seen[$a['normalized']])) {
                    $this->err("questions.$i.answers", "Option {$a['value']} can only be used once in this group (options_reusable is false).");
                }
                $seen[$a['normalized']] = true;
            }
            $out[] = ['payload' => $this->stamp(array_filter(['prompt' => $prompt, 'paragraph' => $paragraph], fn ($v) => $v !== null)), 'answers' => $answers];
        }

        $group = ['options' => $options, 'options_reusable' => $reusable, 'items_heading' => $itemsHeading, 'options_heading' => $optionsHeading, 'display' => $display];

        return ['payload' => $this->stamp(array_filter($group, fn ($v) => $v !== null)), 'questions' => $out];
    }

    private function completion(array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version', 'max_words', 'template', 'word_bank'], 'payload');
        $this->version($payload, 'payload');
        $bank = isset($payload['word_bank']) ? $this->options($payload['word_bank'], 'payload.word_bank', 2, 30) : null;
        $max = $this->int($payload, 'max_words', 'payload', $bank === null, 1, 10);
        $template = $this->template($payload);

        if ($template !== null) {
            preg_match_all('/\[\[(\d+)\]\]/', $template, $m);
            $slots = array_map('intval', $m[1]);
            if (count($slots) !== count(array_unique($slots))) {
                $this->err('payload.template', 'Each [[n]] placeholder may appear only once.');
            }
            foreach ($slots as $n) {
                if ($n < 1 || $n > count($questions)) {
                    $this->err('payload.template', "Placeholder [[$n]] does not match any question position (1 to ".count($questions).').');
                }
            }
            if ($complete) {
                foreach (range(1, count($questions)) as $n) {
                    if (! in_array($n, $slots, true)) {
                        $this->err('payload.template', "Question $n has no [[$n]] placeholder in the template.");
                    }
                }
            }
        }

        $out = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version', 'prompt'], $p);
            $this->version($raw, $p);
            $prompt = $this->text($raw, 'prompt', $p, $template === null, 1000);
            $answers = $bank !== null
                ? $this->labelAnswers($q, $i, $bank, $complete, 1)
                : $this->textAnswers($q, $i, $complete, $max);
            $out[] = ['payload' => $this->stamp($prompt === null ? [] : ['prompt' => $prompt]), 'answers' => $answers];
        }

        $group = ['max_words' => $max, 'template' => $template, 'word_bank' => $bank];

        return ['payload' => $this->stamp(array_filter($group, fn ($v) => $v !== null)), 'questions' => $out];
    }

    private function diagram(array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version', 'image_asset_id', 'max_words', 'options'], 'payload');
        // x/y (percent of the image) are optional; the player overlays the gaps only when every question has both.
        $this->version($payload, 'payload');
        $image = $this->media($payload['image_asset_id'] ?? null, 'payload.image_asset_id', true);
        $options = isset($payload['options']) ? $this->options($payload['options'], 'payload.options', 2, 26) : null;
        $max = $this->int($payload, 'max_words', 'payload', $options === null, 1, 10);

        $out = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version', 'prompt', 'marker', 'x', 'y'], $p);
            $this->version($raw, $p);
            $prompt = $this->text($raw, 'prompt', $p, false, 300);
            $marker = $this->text($raw, 'marker', $p, false, 20);
            if ($prompt === null && $marker === null) {
                $this->err($p, 'Give the label text (prompt) or the marker shown on the image.');
            }
            $x = $this->percent($raw, 'x', $p);
            $y = $this->percent($raw, 'y', $p);
            if ((($raw['x'] ?? null) === null) !== (($raw['y'] ?? null) === null)) {
                $this->err(($raw['x'] ?? null) === null ? "$p.x" : "$p.y", 'x and y go together: give both or neither.');
            }
            $answers = $options !== null
                ? $this->labelAnswers($q, $i, $options, $complete, 1)
                : $this->textAnswers($q, $i, $complete, $max);
            $out[] = ['payload' => $this->stamp(array_filter(['prompt' => $prompt, 'marker' => $marker, 'x' => $x, 'y' => $y], fn ($v) => $v !== null)), 'answers' => $answers];
        }

        $group = ['image_asset_id' => $image, 'max_words' => $max, 'options' => $options];

        return ['payload' => $this->stamp(array_filter($group, fn ($v) => $v !== null)), 'questions' => $out];
    }

    private function writing(QuestionType $type, array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version', 'min_words', 'suggested_minutes', 'image_asset_id'], 'payload');
        $this->version($payload, 'payload');
        $default = $type === QuestionType::WRITING_TASK_2 ? 250 : 150;
        $min = $this->int($payload, 'min_words', 'payload', false, 1, 2000) ?? $default;
        $minutes = $this->int($payload, 'suggested_minutes', 'payload', false, 1, 180);
        $image = null;
        if (isset($payload['image_asset_id'])) {
            if ($type === QuestionType::WRITING_TASK_2) {
                $this->err('payload.image_asset_id', 'Writing Task 2 has no chart or diagram.');
            } else {
                $image = $this->media($payload['image_asset_id'], 'payload.image_asset_id', false);
            }
        }
        if (count($questions) > 1 || ($complete && count($questions) !== 1)) {
            $this->err('questions', 'A Writing task has exactly one question (the task prompt).');
        }

        $out = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version', 'prompt'], $p);
            $this->version($raw, $p);
            $prompt = $this->text($raw, 'prompt', $p, true, 5000);
            if ($this->rawAnswers($q, $i, false, 0) !== []) {
                $this->err("questions.$i.answers", 'Writing tasks are scored against a rubric and take no answer key.');
            }
            $out[] = ['payload' => $this->stamp(['prompt' => $prompt]), 'answers' => []];
        }

        return [
            'payload' => $this->stamp(array_filter(['min_words' => $min, 'suggested_minutes' => $minutes, 'image_asset_id' => $image], fn ($v) => $v !== null)),
            'questions' => $out,
        ];
    }

    private function speaking(QuestionType $type, array $payload, array $questions, bool $complete): array
    {
        $this->only($payload, ['schema_version', 'topic'], 'payload');
        $this->version($payload, 'payload');
        $topic = $this->text($payload, 'topic', 'payload', false, 190);
        $cueCard = $type === QuestionType::SPEAKING_PART_2;
        if ($cueCard && (count($questions) > 1 || ($complete && count($questions) !== 1))) {
            $this->err('questions', 'Speaking Part 2 has exactly one question (the cue card).');
        }
        if ($complete && $questions === []) {
            $this->err('questions', 'A Speaking part needs at least one question.');
        }

        $out = [];
        foreach ($questions as $i => $q) {
            $p = "questions.$i.payload";
            $raw = $this->arr($q['payload'] ?? null, $p);
            $this->only($raw, ['schema_version', 'prompt', 'bullets', 'prep_seconds', 'response_seconds'], $p);
            $this->version($raw, $p);
            $prompt = $this->text($raw, 'prompt', $p, true, 1000);
            $response = $this->int($raw, 'response_seconds', $p, false, 5, 600);
            $bullets = null;
            $prep = null;
            if ($cueCard) {
                $prep = $this->int($raw, 'prep_seconds', $p, false, 0, 600);
                if (isset($raw['bullets'])) {
                    $bullets = [];
                    if (! is_array($raw['bullets']) || ! array_is_list($raw['bullets']) || count($raw['bullets']) > 6) {
                        $this->err("$p.bullets", 'bullets must be a list of at most 6 short texts.');
                    } else {
                        foreach ($raw['bullets'] as $b => $text) {
                            $clean = is_string($text) ? trim(strip_tags($text)) : '';
                            if ($clean === '' || mb_strlen($clean) > 200) {
                                $this->err("$p.bullets.$b", 'Each bullet must be 1 to 200 characters of text.');
                            } else {
                                $bullets[] = $clean;
                            }
                        }
                    }
                }
            } elseif (isset($raw['bullets']) || isset($raw['prep_seconds'])) {
                $this->err($p, 'bullets and prep_seconds belong to the Part 2 cue card only.');
            }
            if ($this->rawAnswers($q, $i, false, 0) !== []) {
                $this->err("questions.$i.answers", 'Speaking prompts are scored against a rubric and take no answer key.');
            }
            $out[] = [
                'payload' => $this->stamp(array_filter(['prompt' => $prompt, 'bullets' => $bullets, 'prep_seconds' => $prep, 'response_seconds' => $response], fn ($v) => $v !== null)),
                'answers' => [],
            ];
        }

        return ['payload' => $this->stamp($topic === null ? [] : ['topic' => $topic]), 'questions' => $out];
    }

    // ---------------------------------------------------------------------------------------------------------
    // Answers
    // ---------------------------------------------------------------------------------------------------------

    /**
     * Raw accepted answers of a question: list of ['value' => trimmed string, 'is_primary' => bool].
     *
     * @return list<array{value: string, is_primary: bool}>
     */
    private function rawAnswers(array $q, int $i, bool $complete, int $exactly): array
    {
        $path = "questions.$i.answers";
        $raw = $q['answers'] ?? [];
        if (! is_array($raw) || ! array_is_list($raw)) {
            $this->err($path, 'answers must be a list.');

            return [];
        }
        $rows = [];
        foreach ($raw as $a => $row) {
            $value = is_array($row) ? ($row['value'] ?? null) : null;
            if (! is_string($value) || trim(strip_tags($value)) === '' || mb_strlen(trim($value)) > 500) {
                $this->err("$path.$a.value", 'Each accepted answer must be 1 to 500 characters of text.');

                continue;
            }
            $rows[] = ['value' => trim(strip_tags($value)), 'is_primary' => (bool) ($row['is_primary'] ?? false)];
        }
        if ($exactly === 1 && (count($rows) > 1 || ($complete && count($rows) === 0))) {
            $this->err($path, count($rows) > 1 ? 'This question type takes exactly one answer.' : 'This question has no answer key. Add the correct answer.');
        }

        return $rows;
    }

    /** Answers that must be one of the option labels (choice, matching, labelled diagram, word bank). */
    private function labelAnswers(array $q, int $i, array $options, bool $complete, int $exactly): array
    {
        $labels = [];
        foreach ($options as $o) {
            $labels[strtoupper($o['label'])] = $o['label'];
        }
        $out = [];
        foreach ($this->rawAnswers($q, $i, $complete, $exactly) as $a) {
            $key = strtoupper($a['value']);
            if (! isset($labels[$key])) {
                $this->err("questions.$i.answers", "Answer '{$a['value']}' is not one of the option labels (".implode(', ', $labels).').');

                continue;
            }
            $out[] = ['value' => $labels[$key], 'normalized' => $key, 'position' => 1, 'is_primary' => true];
        }

        return $out;
    }

    /** Free-text accepted answers (alternatives): normalized, de-duplicated, within the word limit. */
    private function textAnswers(array $q, int $i, bool $complete, ?int $maxWords): array
    {
        $path = "questions.$i.answers";
        $rows = $this->rawAnswers($q, $i, $complete, 0);
        if ($complete && $rows === []) {
            $this->err($path, 'This question has no answer key. Add at least one accepted answer.');
        }
        if (count($rows) > 10) {
            $this->err($path, 'At most 10 accepted answers per question.');
        }
        if (count(array_filter($rows, fn ($r) => $r['is_primary'])) > 1) {
            $this->err($path, 'Only one accepted answer can be primary.');
        }

        $out = [];
        $seen = [];
        $primarySet = count(array_filter($rows, fn ($r) => $r['is_primary'])) === 1;
        foreach ($rows as $n => $row) {
            $norm = AnswerNormalizer::normalize($row['value']);
            if ($norm === '') {
                $this->err($path, "Accepted answer '{$row['value']}' is empty once punctuation is removed.");

                continue;
            }
            if (isset($seen[$norm])) {
                $this->err($path, "Accepted answer '{$row['value']}' duplicates another accepted answer after normalization.");

                continue;
            }
            $seen[$norm] = true;
            if ($maxWords !== null && AnswerNormalizer::wordCount($row['value']) > $maxWords) {
                $this->err($path, "Accepted answer '{$row['value']}' is longer than the {$maxWords}-word limit of the group.");
            }
            $out[] = [
                'value' => $row['value'], 'normalized' => $norm, 'position' => count($out) + 1,
                'is_primary' => $primarySet ? $row['is_primary'] : $n === 0,
            ];
        }

        return $out;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Field helpers
    // ---------------------------------------------------------------------------------------------------------

    private function err(string $path, string $message): void
    {
        $this->errors[$path][] = $message;
    }

    /** Every payload is a strict whitelist: unknown keys (for example `answer`, `correct`) are rejected. */
    private function only(array $data, array $allowed, string $path): void
    {
        foreach (array_keys($data) as $key) {
            if (! in_array($key, $allowed, true)) {
                $this->err("$path.$key", "The field '$key' is not allowed here. Payloads never carry answers: send them in `answers`.");
            }
        }
    }

    private function version(array $data, string $path): void
    {
        if (isset($data['schema_version']) && $data['schema_version'] !== self::SCHEMA_VERSION) {
            $this->err("$path.schema_version", 'Unsupported schema_version (expected '.self::SCHEMA_VERSION.').');
        }
    }

    /** @param  array<string, mixed>  $fields */
    private function stamp(array $fields): array
    {
        return ['schema_version' => self::SCHEMA_VERSION] + $fields;
    }

    private function arr(mixed $value, string $path): array
    {
        if (! is_array($value)) {
            $this->err($path, 'The payload must be an object.');

            return [];
        }

        return $value;
    }

    private function text(array $data, string $key, string $path, bool $required, int $max): ?string
    {
        $value = $data[$key] ?? null;
        if ($value !== null && ! is_string($value)) {
            $this->err("$path.$key", "The $key field must be text.");

            return null;
        }
        $value = $value === null ? '' : trim(strip_tags($value));
        if ($value === '') {
            if ($required) {
                $this->err("$path.$key", "The $key field is required.");
            }

            return null;
        }
        if (mb_strlen($value) > $max) {
            $this->err("$path.$key", "The $key field must be at most $max characters.");
        }

        return $value;
    }

    /** Tags and attributes a completion template (and explanation HTML) may contain: see App\Support\HtmlSanitizer. */
    public const TEMPLATE_TAGS = HtmlSanitizer::RICH_TAGS;

    public const TEMPLATE_ATTRIBUTES = HtmlSanitizer::RICH_ATTRIBUTES;

    private const TEMPLATE_MAX = 20000;

    /**
     * Completion template: text with [[n]] markers and an optional small HTML subset (see TEMPLATE_TAGS). Text with no
     * `<` is kept as typed (trimmed). Anything with a `<` is parsed and rebuilt by HtmlSanitizer, so markers inside
     * cells and list items survive and nothing but the allow-list can be stored.
     */
    private function template(array $data): ?string
    {
        $value = $data['template'] ?? null;
        if ($value !== null && ! is_string($value)) {
            $this->err('payload.template', 'The template field must be text.');

            return null;
        }
        $value = $value === null ? '' : trim($value);
        if (mb_strlen($value) > self::TEMPLATE_MAX * 3) { // refuse to parse a huge document; the real cap is on the clean output
            $this->err('payload.template', 'The template field must be at most '.self::TEMPLATE_MAX.' characters.');

            return null;
        }
        if (str_contains($value, '<')) {
            $value = HtmlSanitizer::clean($value, self::TEMPLATE_TAGS, self::TEMPLATE_ATTRIBUTES) ?? '';
        }
        if ($value === '') {
            return null;
        }
        if (mb_strlen($value) > self::TEMPLATE_MAX) {
            $this->err('payload.template', 'The template field must be at most '.self::TEMPLATE_MAX.' characters.');
        }

        return $value;
    }

    /** Optional percentage (0 to 100, int or float) such as an image coordinate. */
    private function percent(array $data, string $key, string $path): int|float|null
    {
        $value = $data[$key] ?? null;
        if ($value === null) {
            return null;
        }
        if ((! is_int($value) && ! is_float($value)) || $value < 0 || $value > 100) {
            $this->err("$path.$key", "The $key field must be a number from 0 to 100 (percent of the image).");

            return null;
        }

        return $value;
    }

    private function int(array $data, string $key, string $path, bool $required, int $min, int $max): ?int
    {
        $value = $data[$key] ?? null;
        if ($value === null) {
            if ($required) {
                $this->err("$path.$key", "The $key field is required.");
            }

            return null;
        }
        if (! is_int($value) || $value < $min || $value > $max) {
            $this->err("$path.$key", "The $key field must be a whole number from $min to $max.");

            return null;
        }

        return $value;
    }

    private function bool(array $data, string $key, string $path, bool $default): bool
    {
        $value = $data[$key] ?? $default;
        if (! is_bool($value)) {
            $this->err("$path.$key", "The $key field must be true or false.");

            return $default;
        }

        return $value;
    }

    /** @return list<array{label: string, text: string}> */
    private function options(mixed $raw, string $path, int $min, int $max): array
    {
        if (! is_array($raw) || ! array_is_list($raw) || count($raw) < $min || count($raw) > $max) {
            $this->err($path, "Provide between $min and $max options.");

            return [];
        }
        $out = [];
        $seen = [];
        foreach ($raw as $n => $o) {
            $o = is_array($o) ? $o : [];
            $this->only($o, ['label', 'text'], "$path.$n");
            $label = isset($o['label']) && is_string($o['label']) ? trim($o['label']) : '';
            if (! preg_match('/^[A-Za-z0-9]{1,4}$/', $label)) {
                $this->err("$path.$n.label", 'An option label is 1 to 4 letters or digits (for example A, B or iv).');

                continue;
            }
            if (isset($seen[strtoupper($label)])) {
                $this->err("$path.$n.label", "Option label '$label' is used twice.");

                continue;
            }
            $seen[strtoupper($label)] = true;
            $text = $this->text($o, 'text', "$path.$n", true, 500);
            $out[] = ['label' => $label, 'text' => (string) $text];
        }

        return $out;
    }

    /** Resolves an image/diagram media asset by public id (existence and kind; READY is checked at publish). */
    private function media(mixed $publicId, string $path, bool $required): ?string
    {
        if ($publicId === null || $publicId === '') {
            if ($required) {
                $this->err($path, 'An uploaded image or diagram is required.');
            }

            return null;
        }
        $asset = is_string($publicId) ? MediaAsset::query()->where('public_id', $publicId)->first() : null;
        if ($asset === null) {
            $this->err($path, 'The media asset does not exist.');

            return null;
        }
        if (! in_array($asset->kind, [MediaKind::IMAGE, MediaKind::DIAGRAM], true)) {
            $this->err($path, 'The media asset must be an image or diagram, not audio.');

            return null;
        }

        return $asset->public_id;
    }
}
