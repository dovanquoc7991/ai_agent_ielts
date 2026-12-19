<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class AIController extends Controller
{
    private const GEMINI_MODEL = 'gemini-2.5-flash';
    private const GEMINI_TIMEOUT = 60;
    private const GEMINI_MAX_TOKENS = 8192;
    private const GEMINI_TEMPERATURE = 0.6;
    private const MAX_LOCAL_QUESTIONS = 6;

    /**
     * Generate IELTS vocabulary practice questions using Gemini
     */
    public function generateFlashcards(Request $request): JsonResponse
    {
        // Validate input
        $validator = Validator::make($request->all(), [
            'topic_name' => 'required|string|max:255',
            'flashcards' => 'required|array|min:1',
            'flashcards.*.word' => 'required|string',
            'flashcards.*.definition' => 'required|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'error' => 'Invalid input',
                'details' => $validator->errors()
            ], 400);
        }

        $topicName = $request->input('topic_name');
        $flashcards = $request->input('flashcards');

        Log::info('AI Request received', [
            'topic' => $topicName,
            'flashcards_count' => count($flashcards)
        ]);

        // Get API keys
        $apiKeys = $this->getApiKeys();
        if (empty($apiKeys)) {
            Log::error('Gemini API keys missing');
            return $this->fallbackResponse($topicName, $flashcards, 'API keys not configured');
        }

        $lastError = null;

        foreach ($apiKeys as $index => $apiKey) {
            try {
                $response = $this->callGeminiAPI($apiKey, $topicName, $flashcards);
                
                if ($response->successful()) {
                    Log::info("Gemini API responded (Key #{$index})", [
                        'status' => $response->status(),
                        'successful' => $response->successful()
                    ]);
                    
                    $questions = $this->extractQuestionsFromResponse($response);

                    if (!empty($questions)) {
                        return response()->json([
                            'questions' => $questions,
                            'source' => 'gemini_ai',
                            'model' => $this->getGeminiModel(),
                            'topic' => $topicName
                        ]);
                    }
                }
                
                Log::warning("Gemini API key #{$index} failed or returned invalid content", [
                    'status' => $response->status()
                ]);

            } catch (\Throwable $e) {
                $lastError = $e->getMessage();
                Log::warning("Exception with Gemini API key #{$index}", [
                    'message' => $e->getMessage()
                ]);
            }
        }

        // Fallback if all keys fail
        Log::warning('All Gemini API keys failed, using fallback');
        return $this->fallbackResponse($topicName, $flashcards, $lastError);
    }

    /**
     * Grade IELTS Writing task using Gemini
     */
    public function gradeWriting(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'question' => 'required|string',
            'answer' => 'required|string',
            'part' => 'sometimes|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'error' => 'Invalid input',
                'details' => $validator->errors()
            ], 400);
        }

        $question = $request->input('question');
        $answer = $request->input('answer');
        $part = $request->input('part', '2'); // Default to task 2

        $apiKeys = $this->getApiKeys();
        if (empty($apiKeys)) {
            return response()->json(['error' => 'API keys not configured'], 500);
        }

        try {
            $prompt = $this->buildWritingPrompt($question, $answer, $part);
            
            foreach ($apiKeys as $index => $apiKey) {
                try {
                    $response = $this->sendGeminiPrompt($apiKey, $prompt);

                    if ($response->successful()) {
                        $text = data_get($response->json(), 'candidates.0.content.parts.0.text');
                        if ($text) {
                            $cleanedText = $this->cleanJsonResponse($text);
                            $data = json_decode($cleanedText, true);
                            
                            if (json_last_error() === JSON_ERROR_NONE) {
                                return response()->json($data);
                            }
                        }
                    }
                } catch (\Throwable $e) {
                    Log::warning("Grading failed with key #{$index}: " . $e->getMessage());
                    continue;
                }
            }

            Log::error('Gemini Writing Grading Failed with all keys');
            return response()->json(['error' => 'Failed to grade writing'], 500);

        } catch (\Throwable $e) {
            Log::error('Writing grading exception', [
                'message' => $e->getMessage()
            ]);
            return response()->json(['error' => 'Server error processing grading'], 500);
        }
    }

    /**
     * Get all available API keys from config
     * Supports multiple keys for fallback
     */
    private function getApiKeys(): array
    {
        return app(\App\Services\AiApiKeyManager::class)->getKeys('gemini');
    }

    private function getGeminiModel(): string
    {
        return app(\App\Services\AiApiKeyManager::class)->getModel('gemini', self::GEMINI_MODEL);
    }

    /**
     * Call Gemini API with optimized configuration
     */
    private function callGeminiAPI(string $apiKey, string $topicName, array $flashcards)
    {
        $url = sprintf(
            'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent',
            $this->getGeminiModel()
        );

        $prompt = $this->buildPrompt($topicName, $flashcards);

        $payload = [
            'contents' => [
                [
                    'parts' => [
                        ['text' => $prompt]
                    ]
                ]
            ],
            'generationConfig' => [
                'temperature' => self::GEMINI_TEMPERATURE,
                'maxOutputTokens' => self::GEMINI_MAX_TOKENS,
                'responseMimeType' => 'application/json',
            ],
            'safetySettings' => $this->getSafetySettings()
        ];

        return Http::timeout(self::GEMINI_TIMEOUT)
            ->retry(2, 300)
            ->withHeaders([
                'Content-Type' => 'application/json',
                'x-goog-api-key' => $apiKey,
            ])
            ->post($url, $payload);
    }

    /**
     * Generic method to send prompt to Gemini
     */
    private function sendGeminiPrompt(string $apiKey, string $prompt)
    {
        $url = sprintf(
            'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent',
            $this->getGeminiModel()
        );

        $payload = [
            'contents' => [
                [
                    'parts' => [
                        ['text' => $prompt]
                    ]
                ]
            ],
            'generationConfig' => [
                'temperature' => 0.4, // Lower temperature for more consistent grading
                'maxOutputTokens' => self::GEMINI_MAX_TOKENS,
                'responseMimeType' => 'application/json',
            ],
            'safetySettings' => $this->getSafetySettings()
        ];

        return Http::timeout(self::GEMINI_TIMEOUT)
            ->retry(2, 300)
            ->withHeaders([
                'Content-Type' => 'application/json',
                'x-goog-api-key' => $apiKey,
            ])
            ->post($url, $payload);
    }

    private function buildWritingPrompt(string $question, string $answer, string $part): string
    {
        return <<<PROMPT
You are a strict IELTS Writing Examiner.

TASK: Grade the following IELTS Writing Task {$part} submission.

QUESTION:
{$question}

STUDENT ANSWER:
{$answer}

OUTPUT FORMAT (JSON ONLY):
{
  "score": 6.5,
  "feedback": "General feedback about the essay...",
  "criteria": {
    "task_achievement": 6.0,
    "coherence_cohesion": 7.0,
    "lexical_resource": 6.5,
    "grammatical_range_accuracy": 6.0
  },
  "suggestions": [
    "Suggestion 1",
    "Suggestion 2"
  ]
}

Provide a fair band score (0-9, 0.5 increments) based on official IELTS criteria.
PROMPT;
    }

    /**
     * Build optimized prompt
     */
    private function buildPrompt(string $topicName, array $flashcards): string
    {
        $vocabularyList = '';
        foreach ($flashcards as $i => $f) {
            $word = htmlspecialchars($f['word'], ENT_QUOTES, 'UTF-8');
            $def = htmlspecialchars($f['definition'], ENT_QUOTES, 'UTF-8');
            $vocabularyList .= sprintf("%d. %s - %s\n", $i + 1, $word, $def);
        }

        return <<<PROMPT
You are an expert IELTS English teacher.

TASK: Create 3-6 IELTS vocabulary practice questions using the vocabulary below.

TOPIC: {$topicName}

VOCABULARY LIST:
{$vocabularyList}

INSTRUCTIONS:
1. Create a mix of question types (multiple_choice, fill_blank, true_false)
2. Each question must test understanding of one vocabulary word
3. Include clear explanations
4. Questions should be IELTS-appropriate difficulty

OUTPUT FORMAT (PURE JSON ONLY):
{
  "questions": [
    {
      "type": "multiple_choice|fill_blank|true_false",
      "target_word": "The vocabulary word",
      "question": "Question text",
      "options": ["Option1", "Option2", "Option3", "Option4"], // Only for multiple_choice
      "correct_answer": "Correct answer",
      "explanation": "Brief explanation"
    }
  ]
}

IMPORTANT: Return ONLY valid JSON, no additional text.
PROMPT;
    }

    /**
     * Extract and validate questions from API response
     */
    private function extractQuestionsFromResponse($response): array
    {
        $text = data_get($response->json(), 'candidates.0.content.parts.0.text');

        if (!$text) {
            Log::error('Empty Gemini response');
            return [];
        }

        $cleanedText = $this->cleanJsonResponse($text);

        try {
            $data = json_decode($cleanedText, true, 512, JSON_THROW_ON_ERROR);

            if (!isset($data['questions']) || !is_array($data['questions'])) {
                Log::error('Invalid questions structure in response');
                return [];
            }

            // Validate each question structure
            $validQuestions = [];
            foreach ($data['questions'] as $question) {
                if ($this->validateQuestionStructure($question)) {
                    $validQuestions[] = $question;
                }
            }

            return array_slice($validQuestions, 0, self::MAX_LOCAL_QUESTIONS);

        } catch (\JsonException $e) {
            Log::error('JSON parse failed', [
                'error' => $e->getMessage(),
                'text_preview' => mb_substr($cleanedText, 0, 200)
            ]);
            return [];
        }
    }

    /**
     * Clean JSON response from Gemini
     */
    private function cleanJsonResponse(string $text): string
    {
        // Remove markdown code fences
        $text = preg_replace('/^```(?:json)?\s*/i', '', $text);
        $text = preg_replace('/\s*```$/', '', $text);

        // Find JSON object
        if (preg_match('/\{[\s\S]*\}/', $text, $matches)) {
            $text = $matches[0];
        }

        // Remove problematic characters but keep valid whitespace
        $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/u', '', $text);

        // Normalize quotes
        $text = str_replace(
            ['"', '"', "'", "'", '`'],
            ['"', '"', "'", "'", "'"],
            $text
        );

        return trim($text);
    }

    /**
     * Validate question structure
     */
    private function validateQuestionStructure(array $question): bool
    {
        $requiredFields = ['type', 'question', 'correct_answer', 'explanation'];

        foreach ($requiredFields as $field) {
            if (!isset($question[$field]) || empty($question[$field])) {
                return false;
            }
        }

        $validTypes = ['multiple_choice', 'fill_blank', 'true_false'];
        if (!in_array($question['type'], $validTypes)) {
            return false;
        }

        if (
            $question['type'] === 'multiple_choice' &&
            (!isset($question['options']) || !is_array($question['options']) || count($question['options']) < 2)
        ) {
            return false;
        }

        return true;
    }

    /**
     * Generate fallback response
     */
    private function fallbackResponse(string $topicName, array $flashcards, ?string $error = null): JsonResponse
    {
        $questions = $this->generateLocalQuestions($topicName, $flashcards);

        $response = [
            'questions' => $questions,
            'source' => 'local_fallback',
            'topic' => $topicName
        ];

        if ($error) {
            $response['error'] = $error;
        }

        return response()->json($response);
    }

    /**
     * Local fallback generator
     */
    private function generateLocalQuestions(string $topicName, array $flashcards): array
    {
        $questions = [];
        $questionTypes = ['multiple_choice', 'true_false'];

        foreach ($flashcards as $card) {
            $word = htmlspecialchars($card['word'], ENT_QUOTES, 'UTF-8');
            $def = htmlspecialchars($card['definition'], ENT_QUOTES, 'UTF-8');

            // Multiple choice question
            $questions[] = [
                'type' => 'multiple_choice',
                'target_word' => $word,
                'question' => "What does '{$word}' mean in the context of {$topicName}?",
                'options' => [
                    $def,
                    $this->generateWrongDefinition($word, $def),
                    $this->generateWrongDefinition($word, $def),
                    $this->generateWrongDefinition($word, $def)
                ],
                'correct_answer' => $def,
                'explanation' => "In IELTS context, '{$word}' means: {$def}"
            ];

            // True/False question
            $questions[] = [
                'type' => 'true_false',
                'target_word' => $word,
                'question' => "The word '{$word}' can be used to describe '{$def}'.",
                'correct_answer' => 'True',
                'explanation' => "Yes, '{$word}' accurately describes: {$def}"
            ];
        }

        shuffle($questions);
        return array_slice($questions, 0, self::MAX_LOCAL_QUESTIONS);
    }

    /**
     * Generate wrong definition for multiple choice options
     */
    private function generateWrongDefinition(string $word, string $correctDef): string
    {
        $wrongPatterns = [
            "A technical term unrelated to {$word}",
            "The opposite meaning of {$word}",
            "A similar but incorrect definition",
            "A completely different concept"
        ];

        return $wrongPatterns[array_rand($wrongPatterns)];
    }

    /**
     * Get safety settings for Gemini
     */
    private function getSafetySettings(): array
    {
        $categories = [
            'HARM_CATEGORY_HARASSMENT',
            'HARM_CATEGORY_HATE_SPEECH',
            'HARM_CATEGORY_SEXUALLY_EXPLICIT',
            'HARM_CATEGORY_DANGEROUS_CONTENT'
        ];

        return array_map(function ($category) {
            return ['category' => $category, 'threshold' => 'BLOCK_NONE'];
        }, $categories);
    }

    /**
     * Simple Gemini connectivity test
     */
    public function healthCheck(): JsonResponse
    {
        $apiKeys = $this->getApiKeys();

        if (empty($apiKeys)) {
            return response()->json(['status' => 'error', 'message' => 'API keys not configured'], 500);
        }

        $lastError = null;

        foreach ($apiKeys as $index => $apiKey) {
            try {
                $url = sprintf(
                    'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent',
                    $this->getGeminiModel()
                );

                $response = Http::timeout(10)
                    ->withHeaders([
                        'Content-Type' => 'application/json',
                        'x-goog-api-key' => $apiKey,
                    ])
                    ->post($url, [
                        'contents' => [['parts' => [['text' => 'Say "OK"']]]],
                        'generationConfig' => [
                            'temperature' => 0.1,
                            'maxOutputTokens' => 10,
                        ]
                    ]);

                if ($response->successful()) {
                    return response()->json([
                        'status' => 'healthy',
                        'model' => $this->getGeminiModel(),
                        'active_key_index' => $index,
                        'response_time' => $response->handlerStats()['total_time'] ?? null
                    ]);
                }
                
                $lastError = $response->json();

            } catch (\Throwable $e) {
                $lastError = $e->getMessage();
            }
        }

        return response()->json([
            'status' => 'unhealthy',
            'error' => 'All API keys failed',
            'details' => $lastError
        ], 500);
    }
}