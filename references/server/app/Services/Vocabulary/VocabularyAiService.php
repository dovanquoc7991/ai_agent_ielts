<?php

namespace App\Services\Vocabulary;

use App\Models\Vocabulary;
use App\Services\AiApiKeyManager;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Gemini-backed content generation for the Vocabulary module.
 * Mirrors the request style of AIController (key rotation, JSON mime type,
 * safety settings) without touching that controller.
 */
class VocabularyAiService
{
    private const DEFAULT_MODEL = 'gemini-2.5-flash';
    private const TIMEOUT_SECONDS = 90;
    private const MAX_OUTPUT_TOKENS = 8192;
    private const MAX_LIST_ITEMS = 20;

    public function __construct(private readonly AiApiKeyManager $keyManager)
    {
    }

    /**
     * Generate a full vocabulary entry draft.
     *
     * @param array{term:string, examples_count?:int|null, level?:string|null, topic?:string|null, instructions?:string|null} $input
     */
    public function generateEntry(array $input): array
    {
        $term = trim((string) $input['term']);
        $count = (int) ($input['examples_count'] ?? 3) ?: 3;
        $level = $this->normalizeLevel($input['level'] ?? null);
        $topic = trim((string) ($input['topic'] ?? ''));
        $instructions = trim((string) ($input['instructions'] ?? ''));

        $prompt = $this->entryPrompt($term, $count, $level, $topic, $instructions);
        $json = $this->requestJson($prompt, 0.6);

        $source = is_array($json['vocabulary'] ?? null) ? $json['vocabulary'] : $json;

        $type = strtolower($this->str($source['type'] ?? ''));
        if (!in_array($type, Vocabulary::TYPES, true)) {
            $type = str_contains($term, ' ') ? 'phrase' : 'word';
        }

        $entry = [
            'term' => $term,
            'type' => $type,
            'ipa' => $this->str($source['ipa'] ?? ''),
            'part_of_speech' => $this->str($source['part_of_speech'] ?? ''),
            'definition_en' => $this->str($source['definition_en'] ?? ''),
            'meaning_vi' => $this->str($source['meaning_vi'] ?? ''),
            'level' => $level ?? ($this->normalizeLevel($source['level'] ?? null) ?? ''),
            'topic' => $topic !== '' ? $topic : $this->str($source['topic'] ?? ''),
            'synonyms' => $this->list($source['synonyms'] ?? []),
            'antonyms' => $this->list($source['antonyms'] ?? []),
            'collocations' => $this->list($source['collocations'] ?? []),
            'related_phrases' => $this->list($source['related_phrases'] ?? []),
            'usage_note' => $this->str($source['usage_note'] ?? ''),
            'examples' => array_slice($this->examples($source['examples'] ?? [], $term), 0, $count),
        ];

        if ($entry['meaning_vi'] === '' && $entry['definition_en'] === '' && $entry['examples'] === []) {
            throw new VocabularyAiException('The AI response did not contain usable vocabulary content.');
        }

        return $entry;
    }

    /**
     * @param array{term:string, level?:string|null, topic?:string|null, mode:string, sentence?:string|null, count?:int|null, existing_sentences?:array|null} $input
     * @return array<int, array{sentence:string, translation_vi:string, highlight:string}>
     */
    public function generateExamples(array $input): array
    {
        $term = trim((string) $input['term']);
        $mode = (string) $input['mode'];
        $wanted = $mode === 'more' ? max(1, min(5, (int) ($input['count'] ?? 2) ?: 2)) : 1;

        $existing = array_values(array_filter(
            array_map(fn ($s) => $this->str($s), (array) ($input['existing_sentences'] ?? [])),
            static fn ($s) => $s !== ''
        ));

        $prompt = $this->examplePrompt(
            $term,
            $mode,
            $wanted,
            $this->normalizeLevel($input['level'] ?? null),
            trim((string) ($input['topic'] ?? '')),
            trim((string) ($input['sentence'] ?? '')),
            $existing
        );

        $json = $this->requestJson($prompt, $mode === 'improve' ? 0.5 : 0.8);
        $examples = $this->examples($json['examples'] ?? (array_is_list($json) ? $json : []), $term);

        // Drop exact duplicates of sentences the admin already has.
        $existingLower = array_map('mb_strtolower', $existing);
        $examples = array_values(array_filter(
            $examples,
            static fn ($e) => !in_array(mb_strtolower($e['sentence']), $existingLower, true)
        ));

        if ($examples === []) {
            throw new VocabularyAiException('The AI response did not contain usable examples.');
        }

        return array_slice($examples, 0, $wanted);
    }

    /**
     * @param string[] $sentences
     * @return string[] Vietnamese translations, same length and order.
     */
    public function translate(string $term, array $sentences): array
    {
        $sentences = array_values(array_map(fn ($s) => $this->str($s), $sentences));
        $json = $this->requestJson($this->translatePrompt(trim($term), $sentences), 0.3);

        $raw = $json['translations'] ?? (array_is_list($json) ? $json : null);
        if (!is_array($raw) || count($raw) !== count($sentences)) {
            throw new VocabularyAiException('The AI response did not contain the expected number of translations.');
        }

        $translations = array_map(function ($item) {
            if (is_array($item)) {
                $item = $item['translation_vi'] ?? $item['translation'] ?? '';
            }

            return $this->str($item);
        }, array_values($raw));

        if (count(array_filter($translations, static fn ($t) => $t !== '')) === 0) {
            throw new VocabularyAiException('The AI response did not contain usable translations.');
        }

        return $translations;
    }

    /* ------------------------------------------------------------------
     | Prompts
     * ------------------------------------------------------------------ */

    private function entryPrompt(string $term, int $count, ?string $level, string $topic, string $instructions): string
    {
        $termJson = $this->quote($term);
        $levelLine = $level
            ? "Target CEFR level: {$level}. Use exactly \"{$level}\" as the level."
            : 'Estimate the CEFR level (one of A1, A2, B1, B2, C1, C2) of the term.';
        $topicLine = $topic !== '' ? 'Topic / context: ' . $this->quote($topic) . '. Use it as the topic and make examples fit it.' : 'Suggest a short English topic label (e.g. "Environment", "Education").';
        $extra = $instructions !== '' ? "Additional instructions from the teacher (follow them if they do not conflict with the format): " . $this->quote($instructions) : '';

        return <<<PROMPT
You are an expert IELTS teacher and lexicographer writing a vocabulary entry for Vietnamese learners preparing for IELTS.

Term: {$termJson}
{$levelLine}
{$topicLine}
Number of example sentences: {$count}
{$extra}

Return ONLY a JSON object with exactly this structure:
{
  "term": string,
  "type": "word" | "phrase" | "idiom" | "collocation",
  "ipa": string (British IPA in slashes, e.g. "/ˈsʌs.tən.ə.bəl/"; empty string for long phrases if not meaningful),
  "part_of_speech": string (e.g. "noun", "verb", "adjective", "phrasal verb", "idiom"),
  "definition_en": string (clear learner-friendly English definition),
  "meaning_vi": string (natural Vietnamese meaning, written in Vietnamese),
  "level": "A1" | "A2" | "B1" | "B2" | "C1" | "C2",
  "topic": string,
  "synonyms": string[] (up to 6),
  "antonyms": string[] (up to 6, may be empty),
  "collocations": string[] (up to 8 common collocations useful for IELTS),
  "related_phrases": string[] (up to 6 word-family items or related expressions),
  "usage_note": string (IELTS-oriented usage notes: register, typical Writing/Speaking contexts, common mistakes; empty string if nothing relevant),
  "examples": [
    { "sentence": string, "translation_vi": string, "highlight": string }
  ]
}

Rules for examples:
- Provide exactly {$count} natural, varied sentences suitable for IELTS Writing or Speaking.
- "translation_vi" is a natural Vietnamese translation of the sentence, written in Vietnamese.
- "highlight" MUST be the exact substring of "sentence" (same spelling and case) where the target term appears; an inflected form (e.g. plural, past tense) is allowed.
- Do not number the sentences and do not add markdown.
PROMPT;
    }

    private function examplePrompt(string $term, string $mode, int $count, ?string $level, string $topic, string $sentence, array $existing): string
    {
        $termJson = $this->quote($term);
        $context = [];
        if ($level) {
            $context[] = "Target CEFR level: {$level}.";
        }
        if ($topic !== '') {
            $context[] = 'Topic / context: ' . $this->quote($topic) . '.';
        }
        $contextText = implode("\n", $context);

        $existingText = $existing
            ? "Existing example sentences (do NOT repeat or closely paraphrase them):\n" . implode("\n", array_map(fn ($s) => '- ' . $this->quote($s), array_slice($existing, 0, 30)))
            : '';

        $task = match ($mode) {
            'improve' => 'Improve this example sentence so it is more natural, accurate and IELTS-appropriate while keeping its meaning and still using the term: ' . $this->quote($sentence) . '. Return exactly 1 example.',
            'more' => "Write {$count} new, varied example sentences using the term. Return exactly {$count} examples.",
            default => 'Write 1 fresh example sentence using the term' . ($sentence !== '' ? ' to replace this one: ' . $this->quote($sentence) : '') . '. Return exactly 1 example.',
        };

        return <<<PROMPT
You are an expert IELTS teacher writing example sentences for Vietnamese learners.

Target term: {$termJson}
{$contextText}
{$existingText}

Task: {$task}

Return ONLY a JSON object with this structure:
{ "examples": [ { "sentence": string, "translation_vi": string, "highlight": string } ] }

Rules:
- Sentences must be natural and suitable for IELTS Writing or Speaking.
- "translation_vi" is a natural Vietnamese translation, written in Vietnamese.
- "highlight" MUST be the exact substring of "sentence" (same spelling and case) where the target term appears; an inflected form is allowed.
- No markdown, no numbering.
PROMPT;
    }

    private function translatePrompt(string $term, array $sentences): string
    {
        $count = count($sentences);
        $sentencesJson = json_encode($sentences, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        $termJson = $this->quote($term);

        return <<<PROMPT
Translate each English sentence below into natural Vietnamese for IELTS learners. The sentences illustrate the term {$termJson}; translate the term in a way that fits each context.

Sentences (JSON array, {$count} items):
{$sentencesJson}

Return ONLY a JSON object: { "translations": string[] } containing exactly {$count} Vietnamese translations in the same order as the input.
PROMPT;
    }

    /* ------------------------------------------------------------------
     | Gemini transport
     * ------------------------------------------------------------------ */

    /**
     * Send a prompt to Gemini, trying each configured key in turn, and return
     * the decoded JSON payload.
     *
     * @throws VocabularyAiException
     */
    private function requestJson(string $prompt, float $temperature): array
    {
        try {
            $keys = $this->keyManager->getKeys('gemini');
        } catch (Throwable $e) {
            Log::warning('Vocabulary AI: unable to read Gemini keys', ['error' => $e->getMessage()]);
            $keys = [];
        }

        if (empty($keys)) {
            throw new VocabularyAiException('AI service is not configured. Please add a Gemini API key.');
        }

        $model = $this->keyManager->getModel('gemini', self::DEFAULT_MODEL);
        $url = sprintf('https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent', $model);

        $payload = [
            'contents' => [['parts' => [['text' => $prompt]]]],
            'generationConfig' => [
                'temperature' => $temperature,
                'maxOutputTokens' => self::MAX_OUTPUT_TOKENS,
                'responseMimeType' => 'application/json',
            ],
            'safetySettings' => $this->safetySettings(),
        ];

        foreach (array_values($keys) as $index => $key) {
            try {
                $response = Http::timeout(self::TIMEOUT_SECONDS)
                    ->withHeaders([
                        'Content-Type' => 'application/json',
                        'x-goog-api-key' => $key,
                    ])
                    ->post($url, $payload);

                if (!$response->successful()) {
                    Log::warning('Vocabulary AI: Gemini request failed', [
                        'key_index' => $index,
                        'status' => $response->status(),
                    ]);
                    continue;
                }

                $decoded = $this->decode($this->extractText($response->json()));
                if ($decoded !== null) {
                    return $decoded;
                }

                Log::warning('Vocabulary AI: Gemini returned unparsable JSON', ['key_index' => $index]);
            } catch (Throwable $e) {
                Log::warning('Vocabulary AI: Gemini request error', [
                    'key_index' => $index,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        throw new VocabularyAiException('AI service is temporarily unavailable. Please try again later.');
    }

    private function extractText(mixed $body): string
    {
        $parts = data_get($body, 'candidates.0.content.parts', []);
        if (!is_array($parts)) {
            return '';
        }

        $text = '';
        foreach ($parts as $part) {
            if (is_array($part) && empty($part['thought']) && isset($part['text']) && is_string($part['text'])) {
                $text .= $part['text'];
            }
        }

        return $text;
    }

    private function decode(string $text): ?array
    {
        $text = trim($text);
        if ($text === '') {
            return null;
        }

        $decoded = json_decode($text, true);
        if (is_array($decoded)) {
            return $decoded;
        }

        // Same clean-up strategy as AIController::cleanJsonResponse().
        $text = preg_replace('/^```(?:json)?\s*/i', '', $text);
        $text = preg_replace('/\s*```$/', '', $text);
        if (preg_match('/\{[\s\S]*\}/', $text, $matches)) {
            $text = $matches[0];
        }
        $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $text) ?? $text;
        $text = preg_replace('/,\s*([\]}])/', '$1', $text) ?? $text;

        $decoded = json_decode($text, true);

        return is_array($decoded) ? $decoded : null;
    }

    private function safetySettings(): array
    {
        return array_map(
            static fn ($category) => ['category' => $category, 'threshold' => 'BLOCK_NONE'],
            [
                'HARM_CATEGORY_HARASSMENT',
                'HARM_CATEGORY_HATE_SPEECH',
                'HARM_CATEGORY_SEXUALLY_EXPLICIT',
                'HARM_CATEGORY_DANGEROUS_CONTENT',
            ]
        );
    }

    /* ------------------------------------------------------------------
     | Normalisation helpers
     * ------------------------------------------------------------------ */

    /**
     * @return array<int, array{sentence:string, translation_vi:string, highlight:string}>
     */
    private function examples(mixed $raw, string $term): array
    {
        if (!is_array($raw)) {
            return [];
        }

        $result = [];
        foreach ($raw as $item) {
            if (is_string($item)) {
                $item = ['sentence' => $item];
            }
            if (!is_array($item)) {
                continue;
            }

            $sentence = $this->str($item['sentence'] ?? $item['example'] ?? '');
            if ($sentence === '') {
                continue;
            }

            $result[] = [
                'sentence' => $sentence,
                'translation_vi' => $this->str($item['translation_vi'] ?? $item['translation'] ?? ''),
                'highlight' => $this->highlight($sentence, $this->str($item['highlight'] ?? ''), $term),
            ];
        }

        return $result;
    }

    /**
     * Ensure the highlight is an exact substring of the sentence. Falls back to
     * locating the term (case-insensitively) and returning the original casing.
     */
    private function highlight(string $sentence, string $highlight, string $term): string
    {
        foreach ([$highlight, $term] as $candidate) {
            if ($candidate === '') {
                continue;
            }
            if (mb_strpos($sentence, $candidate) !== false) {
                return $candidate;
            }
            $offset = mb_stripos($sentence, $candidate);
            if ($offset !== false) {
                return mb_substr($sentence, $offset, mb_strlen($candidate));
            }
        }

        return '';
    }

    private function list(mixed $value): array
    {
        if (is_string($value)) {
            $value = preg_split('/\s*[,;\n]\s*/', $value) ?: [];
        }
        if (!is_array($value)) {
            return [];
        }

        $result = [];
        foreach ($value as $item) {
            $item = $this->str($item);
            if ($item !== '' && !in_array($item, $result, true)) {
                $result[] = $item;
            }
            if (count($result) >= self::MAX_LIST_ITEMS) {
                break;
            }
        }

        return $result;
    }

    private function normalizeLevel(mixed $level): ?string
    {
        if (!is_string($level)) {
            return null;
        }
        $level = strtoupper(trim($level));

        return in_array($level, Vocabulary::LEVELS, true) ? $level : null;
    }

    private function str(mixed $value): string
    {
        return is_scalar($value) ? trim((string) $value) : '';
    }

    private function quote(string $value): string
    {
        return json_encode($value, JSON_UNESCAPED_UNICODE) ?: '""';
    }
}
