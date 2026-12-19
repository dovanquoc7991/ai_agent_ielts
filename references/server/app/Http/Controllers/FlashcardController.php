<?php

namespace App\Http\Controllers;

use App\Models\Flashcard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class FlashcardController extends Controller
{
    private const GEMINI_MODEL = 'gemini-2.5-flash';
    private const GEMINI_TIMEOUT = 60;
    private const GEMINI_TEMPERATURE = 0.7;

    /**
     * Lấy danh sách flashcard của user hiện tại.
     * GET /api/flashcards
     */
    public function index(Request $request)
    {
        $mode = $request->query('mode', 'my');

        if ($mode === 'others') {
            $flashcards = Flashcard::where('user_id', '!=', Auth::id())
                ->orderBy('created_at', 'desc')
                ->limit(1000)
                ->get();
        } else {
            $flashcards = Flashcard::where('user_id', Auth::id())
                ->orderBy('created_at', 'desc')
                ->get();
        }

        return response()->json($flashcards);
    }

    /**
     * Thêm từ mới, tự động gọi AI để tạo định nghĩa và ví dụ.
     * POST /api/flashcards
     */
    public function store(Request $request)
    {
        $request->validate([
            'word' => 'required|string|max:255',
            'definition' => 'nullable|string',
            'example' => 'nullable|string',
        ]);

        $word = trim($request->input('word'));
        $definition = $request->input('definition');
        $example = $request->input('example');

        // Nếu người dùng nhập thủ công (có definition và example), lưu trực tiếp
        if ($definition && $example) {
            $flashcard = Flashcard::create([
                'user_id' => Auth::id(),
                'word' => $word,
                'definition' => $definition,
                'example' => $example,
            ]);
            return response()->json($flashcard, 201);
        }

        // 1. Gọi AI để lấy nội dung (Definition & Example)
        $aiData = $this->fetchAiContent($word);

        if (!$aiData) {
            return response()->json([
                'message' => 'Unable to generate content for this word at the moment.'
            ], 503);
        }

        // 2. Lưu vào database
        $flashcard = Flashcard::create([
            'user_id' => Auth::id(),
            'word' => $word,
            'definition' => $aiData['definition'],
            'example' => $aiData['example'],
        ]);

        return response()->json($flashcard, 201);
    }

    /**
     * Cập nhật thông tin flashcard (tiến độ học, trạng thái).
     * PATCH /api/flashcards/{id}
     */
    public function update(Request $request, $id)
    {
        $flashcard = Flashcard::where('id', $id)
            ->where('user_id', Auth::id())
            ->firstOrFail();

        $validated = $request->validate([
            'mastered' => 'sometimes|boolean',
            'difficulty' => 'sometimes|in:easy,medium,hard',
            'lastReviewed' => 'sometimes|date',
            'reviewCount' => 'sometimes|integer',
            'accuracy' => 'sometimes|numeric',
        ]);

        // Map dữ liệu từ camelCase (Frontend) sang snake_case (Database)
        $updateData = [];
        if (array_key_exists('mastered', $validated)) {
            $updateData['mastered'] = $validated['mastered'];
        }
        if (array_key_exists('difficulty', $validated)) {
            $updateData['difficulty'] = $validated['difficulty'];
        }
        if (array_key_exists('lastReviewed', $validated)) {
            $updateData['last_reviewed'] = $validated['lastReviewed'];
        }
        if (array_key_exists('reviewCount', $validated)) {
            $updateData['review_count'] = $validated['reviewCount'];
        }
        if (array_key_exists('accuracy', $validated)) {
            $updateData['accuracy'] = $validated['accuracy'];
        }

        $flashcard->update($updateData);

        return response()->json($flashcard);
    }

    /**
     * Xóa flashcard.
     * DELETE /api/flashcards/{id}
     */
    public function destroy($id)
    {
        $flashcard = Flashcard::where('id', $id)
            ->where('user_id', Auth::id())
            ->firstOrFail();

        $flashcard->delete();

        return response()->json(['message' => 'Deleted successfully']);
    }

    /**
     * Hàm helper gọi Gemini API để sinh nội dung JSON.
     */
    private function fetchAiContent(string $word): ?array
    {
        $apiKeys = app(\App\Services\AiApiKeyManager::class)->getKeys('gemini');

        // Fallback nếu chưa cấu hình key (để tránh lỗi crash khi test local)
        if (empty($apiKeys)) {
            return [
                'definition' => "Definition of '$word' (AI Key missing)",
                'example' => "Example sentence for '$word'."
            ];
        }

        $prompt = "Translate the English word '{$word}' to Vietnamese. Return a JSON object with exactly two keys: 'definition' (The Vietnamese meaning. Include English synonyms in parentheses if available) and 'example' (An English sentence using the word).";

        foreach ($apiKeys as $apiKey) {
            try {
                $response = $this->callGeminiAPI($apiKey, $prompt);

                if ($response->successful()) {
                    $text = data_get($response->json(), 'candidates.0.content.parts.0.text');
                    if ($text) {
                        $cleanedText = $this->cleanJsonResponse($text);
                        $data = json_decode($cleanedText, true);
                        if (is_array($data)) {
                            return $data;
                        }
                    }
                } else {
                    Log::error('Flashcard AI Error: ' . $response->body());
                }
            } catch (\Exception $e) {
                Log::error('Flashcard AI Exception: ' . $e->getMessage());
            }
        }

        return null;
    }

    /**
     * Call Gemini API with optimized configuration
     */
    private function callGeminiAPI(string $apiKey, string $prompt)
    {
        $url = sprintf(
            'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent',
            app(\App\Services\AiApiKeyManager::class)->getModel('gemini', self::GEMINI_MODEL)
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
                'temperature' => self::GEMINI_TEMPERATURE,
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
     * Clean JSON response from Gemini
     */
    private function cleanJsonResponse(string $text): string
    {
        // Remove markdown code fences
        $text = preg_replace('/^```(?:json)?\s*/i', '', $text);
        $text = preg_replace('/\s*```$/', '', $text);

        return trim($text);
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
}