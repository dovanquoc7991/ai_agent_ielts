<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Throwable;

class AudioController extends Controller
{
    private const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';

    private function resolveUploadedFilePath(?string $url): ?string
    {
        $url = trim((string) $url);
        if ($url === '') {
            return null;
        }

        $path = parse_url($url, PHP_URL_PATH);
        if (!is_string($path) || $path === '') {
            return null;
        }

        $relativePath = null;

        if (Str::contains($path, '/public/')) {
            $relativePath = Str::after($path, '/public/');
        } elseif (Str::startsWith($path, '/')) {
            $relativePath = ltrim($path, '/\\');
        }

        if (!is_string($relativePath) || $relativePath === '') {
            return null;
        }

        $relativePath = ltrim($relativePath, '/\\');

        if ($relativePath === '' || Str::contains($relativePath, '..')) {
            return null;
        }

        $candidate = public_path($relativePath);
        if (File::exists($candidate)) {
            return $candidate;
        }

        $uploadsCandidate = public_path('uploads/' . basename($relativePath));
        if (File::exists($uploadsCandidate)) {
            return $uploadsCandidate;
        }

        return $candidate;
    }

    private function createTemporaryAudioFileFromUrl(string $url): ?array
    {
        if (!filter_var($url, FILTER_VALIDATE_URL)) {
            return null;
        }

        $response = Http::timeout(60)->get($url);
        if (!$response->successful()) {
            Log::warning('Failed to download audio from URL for transcription.', [
                'url' => $url,
                'status' => $response->status(),
            ]);

            return null;
        }

        $body = $response->body();
        if (!is_string($body) || $body === '') {
            return null;
        }

        $contentType = strtolower((string) $response->header('Content-Type', ''));
        if (Str::contains($contentType, 'audio/mpeg')) {
            $extension = 'mp3';
        } elseif (Str::contains($contentType, 'audio/wav')) {
            $extension = 'wav';
        } elseif (Str::contains($contentType, 'audio/ogg')) {
            $extension = 'ogg';
        } elseif (Str::contains($contentType, 'audio/mp4') || Str::contains($contentType, 'video/mp4')) {
            $extension = 'mp4';
        } else {
            $extension = pathinfo(parse_url($url, PHP_URL_PATH) ?? '', PATHINFO_EXTENSION) ?: 'mp3';
        }

        $tempPath = tempnam(sys_get_temp_dir(), 'audio_transcribe_');
        if (!$tempPath) {
            return null;
        }

        $finalPath = $tempPath . '.' . $extension;
        if (!@file_put_contents($finalPath, $body)) {
            @unlink($tempPath);
            return null;
        }

        @unlink($tempPath);

        return [
            'path' => $finalPath,
            'cleanup' => true,
        ];
    }

    private function getGeminiApiKeys(): array
    {
        return app(\App\Services\AiApiKeyManager::class)->getKeys('gemini');
    }

    private function formatTimestamp(float|int $seconds): string
    {
        $seconds = max(0, (int) floor((float) $seconds));
        $minutes = intdiv($seconds, 60);
        $remainingSeconds = $seconds % 60;

        return sprintf('%d:%02d', $minutes, $remainingSeconds);
    }

    private function normalizeTimestampString(mixed $timestamp): ?string
    {
        if (is_string($timestamp)) {
            $timestamp = trim($timestamp);
            if ($timestamp === '') {
                return null;
            }

            if (preg_match('/^\d{1,2}:\d{2}(?::\d{2})?$/', $timestamp)) {
                return $timestamp;
            }
        }

        if (is_numeric($timestamp)) {
            return $this->formatTimestamp((float) $timestamp);
        }

        return null;
    }

    private function buildTranscriptScript(array $segments): ?string
    {
        $lines = [];

        foreach ($segments as $segment) {
            if (!is_array($segment)) {
                continue;
            }

            $text = trim((string) data_get($segment, 'text', ''));
            $timestamp = $this->normalizeTimestampString(
                data_get($segment, 'timestamp', data_get($segment, 'start', data_get($segment, 'time')))
            );

            if ($text === '' || $timestamp === null) {
                continue;
            }

            $normalizedText = preg_replace('/\s+/', ' ', $text) ?? $text;
            $lines[] = sprintf('(%s) %s', $timestamp, $normalizedText);
        }

        return $lines === [] ? null : implode("\n", $lines);
    }

    private function guessAudioMimeType(string $filePath): string
    {
        $mimeType = File::mimeType($filePath);
        if (is_string($mimeType) && $mimeType !== '') {
            return $mimeType;
        }

        return match (strtolower(pathinfo($filePath, PATHINFO_EXTENSION))) {
            'mp3' => 'audio/mpeg',
            'wav' => 'audio/wav',
            'ogg' => 'audio/ogg',
            'm4a' => 'audio/mp4',
            'mp4' => 'video/mp4',
            default => 'audio/mpeg',
        };
    }

    private function uploadAudioToGemini(string $filePath, string $apiKey): ?array
    {
        if (!File::exists($filePath)) {
            return null;
        }

        $mimeType = $this->guessAudioMimeType($filePath);
        $displayName = basename($filePath);
        $fileSize = File::size($filePath);

        $startResponse = Http::timeout(60)
            ->withHeaders([
                'x-goog-api-key' => $apiKey,
                'X-Goog-Upload-Protocol' => 'resumable',
                'X-Goog-Upload-Command' => 'start',
                'X-Goog-Upload-Header-Content-Length' => (string) $fileSize,
                'X-Goog-Upload-Header-Content-Type' => $mimeType,
                'Content-Type' => 'application/json',
            ])
            ->post(self::GEMINI_BASE_URL . '/upload/v1beta/files', [
                'file' => [
                    'display_name' => $displayName,
                ],
            ]);

        if (!$startResponse->successful()) {
            Log::warning('Gemini file upload start failed.', [
                'status' => $startResponse->status(),
                'body' => $startResponse->body(),
            ]);

            return null;
        }

        $uploadUrl = $startResponse->header('x-goog-upload-url');
        if (!is_string($uploadUrl) || trim($uploadUrl) === '') {
            Log::warning('Gemini file upload did not return an upload URL.');
            return null;
        }

        $uploadResponse = Http::timeout(180)
            ->withHeaders([
                'X-Goog-Upload-Offset' => '0',
                'X-Goog-Upload-Command' => 'upload, finalize',
                'Content-Length' => (string) $fileSize,
                'Content-Type' => $mimeType,
            ])
            ->withBody(File::get($filePath), $mimeType)
            ->post($uploadUrl);

        if (!$uploadResponse->successful()) {
            Log::warning('Gemini file upload finalize failed.', [
                'status' => $uploadResponse->status(),
                'body' => $uploadResponse->body(),
            ]);

            return null;
        }

        $json = $uploadResponse->json();
        if (!is_array($json)) {
            return null;
        }

        $file = data_get($json, 'file', $json);
        $fileUri = data_get($file, 'uri');
        $fileMimeType = data_get($file, 'mime_type', data_get($file, 'mimeType', $mimeType));

        if (!is_string($fileUri) || trim($fileUri) === '') {
            Log::warning('Gemini file upload succeeded but file URI is missing.', [
                'response' => $json,
            ]);

            return null;
        }

        return [
            'name' => data_get($file, 'name'),
            'uri' => $fileUri,
            'mime_type' => is_string($fileMimeType) && $fileMimeType !== '' ? $fileMimeType : $mimeType,
        ];
    }

    private function extractGeminiTextOutput(array $json): ?string
    {
        foreach (['output_text', 'outputText', 'text'] as $key) {
            $directText = data_get($json, $key);
            if (is_string($directText) && trim($directText) !== '') {
                return $directText;
            }
        }

        $outputs = data_get($json, 'outputs', []);
        if (!is_array($outputs)) {
            $outputs = [];
        }

        foreach ($outputs as $output) {
            if (!is_array($output)) {
                if (is_string($output) && trim($output) !== '') {
                    return $output;
                }

                continue;
            }

            $type = data_get($output, 'type');
            $text = data_get($output, 'text');
            if ($type === 'text' && is_string($text) && trim($text) !== '') {
                return $text;
            }

            $parts = data_get($output, 'parts', []);
            if (is_array($parts)) {
                foreach ($parts as $part) {
                    $partText = is_array($part) ? data_get($part, 'text') : null;
                    if (is_string($partText) && trim($partText) !== '') {
                        return $partText;
                    }
                }
            }
        }

        $steps = data_get($json, 'steps', []);
        if (is_array($steps)) {
            foreach ($steps as $step) {
                if (!is_array($step)) {
                    continue;
                }

                foreach (['output_text', 'outputText', 'text'] as $key) {
                    $stepText = data_get($step, $key);
                    if (is_string($stepText) && trim($stepText) !== '') {
                        return $stepText;
                    }
                }

                $content = data_get($step, 'content', []);
                if (is_array($content)) {
                    foreach ($content as $part) {
                        if (!is_array($part)) {
                            continue;
                        }

                        $partText = data_get($part, 'text');
                        if (is_string($partText) && trim($partText) !== '') {
                            return $partText;
                        }
                    }
                }
            }
        }

        $candidates = data_get($json, 'candidates', []);
        if (is_array($candidates)) {
            foreach ($candidates as $candidate) {
                if (!is_array($candidate)) {
                    continue;
                }

                $content = data_get($candidate, 'content.parts', []);
                if (is_array($content)) {
                    foreach ($content as $part) {
                        if (!is_array($part)) {
                            continue;
                        }

                        $partText = data_get($part, 'text');
                        if (is_string($partText) && trim($partText) !== '') {
                            return $partText;
                        }
                    }
                }
            }
        }

        return null;
    }

    private function requestTranscriptFromGemini(string $fileUri, string $mimeType, string $apiKey): ?array
    {
        $fallbackModel = trim((string) config('services.gemini.transcription_model', 'gemini-3.5-flash'));
        $model = app(\App\Services\AiApiKeyManager::class)->getModel('gemini', $fallbackModel);
        $schema = [
            'type' => 'object',
            'properties' => [
                'segments' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'timestamp' => ['type' => 'string'],
                            'text' => ['type' => 'string'],
                            'start' => ['type' => 'number'],
                        ],
                        'required' => ['timestamp', 'text'],
                    ],
                ],
            ],
            'required' => ['segments'],
        ];

        $prompt = <<<PROMPT
Transcribe this IELTS listening audio into timestamped segments.
Return only valid JSON that matches the schema.
Rules:
- Use English.
- Keep each segment concise and faithful to the audio.
- The "timestamp" field must be the starting time in MM:SS format.
- The timestamps must be strictly increasing and anchored to the actual spoken moment, not rounded lazily.
- The "text" field must be the spoken content for that segment.
- Do not add commentary, labels, or markdown.
PROMPT;

        $response = Http::timeout(180)
            ->retry(2, 300)
            ->withHeaders([
                'Content-Type' => 'application/json',
                'x-goog-api-key' => $apiKey,
            ])
            ->post(self::GEMINI_BASE_URL . '/v1beta/interactions', [
                'model' => $model,
                'input' => [
                    [
                        'type' => 'text',
                        'text' => $prompt,
                    ],
                    [
                        'type' => 'audio',
                        'uri' => $fileUri,
                        'mime_type' => $mimeType,
                    ],
                ],
                'response_format' => $schema,
            ]);

        if (!$response->successful()) {
            Log::warning('Gemini transcript request failed.', [
                'status' => $response->status(),
                'body' => $response->body(),
                'model' => $model,
            ]);

            return null;
        }

        $json = $response->json();
        if (!is_array($json)) {
            return null;
        }

        $outputText = $this->extractGeminiTextOutput($json);
        if (!is_string($outputText) || trim($outputText) === '') {
            Log::warning('Gemini transcript response did not contain text output.', [
                'response' => $json,
            ]);

            return null;
        }

        $cleanedText = trim($outputText);
        $decoded = json_decode($cleanedText, true);
        if (!is_array($decoded)) {
            $cleanedText = preg_replace('/^```(?:json)?\s*/i', '', $cleanedText) ?? $cleanedText;
            $cleanedText = preg_replace('/\s*```$/', '', $cleanedText) ?? $cleanedText;
            $decoded = json_decode(trim($cleanedText), true);
        }

        if (!is_array($decoded) && preg_match('/\{[\s\S]*\}/', $cleanedText, $matches)) {
            $decoded = json_decode($matches[0], true);
        }

        if (!is_array($decoded)) {
            Log::warning('Gemini transcript JSON could not be decoded.', [
                'text_preview' => mb_substr($cleanedText, 0, 500),
                'response_keys' => array_keys($json),
            ]);

            return null;
        }

        $segments = data_get($decoded, 'segments', []);
        if (!is_array($segments) || $segments === []) {
            return null;
        }

        $script = $this->buildTranscriptScript($segments);
        if ($script === null) {
            return null;
        }

        return [
            'script' => $script,
            'segments' => $segments,
            'model' => $model,
        ];
    }

    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'file' => 'required|file|mimes:mp3,wav,ogg,m4a,mp4|max:51200',
        ]);

        if ($validator->fails()) {
            return response()->json(['error' => $validator->errors()->first()], 400);
        }

        if ($request->hasFile('file')) {
            $file = $request->file('file');
            $filename = time() . '_' . preg_replace("/[^a-zA-Z0-9\._-]/", "", $file->getClientOriginalName());

            $file->move(public_path('uploads'), $filename);

            $storedPath = public_path('uploads/' . $filename);
            $transcript = null;

            foreach ($this->getGeminiApiKeys() as $index => $apiKey) {
                try {
                    $uploadedFile = $this->uploadAudioToGemini($storedPath, $apiKey);
                    if (!$uploadedFile) {
                        continue;
                    }

                    $transcript = $this->requestTranscriptFromGemini(
                        $uploadedFile['uri'],
                        $uploadedFile['mime_type'],
                        $apiKey
                    );

                    if ($transcript !== null) {
                        break;
                    }
                } catch (Throwable $e) {
                    Log::warning("Gemini audio transcription attempt failed for key #{$index}.", [
                        'message' => $e->getMessage(),
                    ]);
                }
            }

            $response = [
                'success' => true,
                'url' => url('public/uploads/' . $filename),
                'transcript' => $transcript,
            ];

            if ($transcript === null) {
                $response['transcription_warning'] = 'Audio was uploaded successfully, but transcript generation is unavailable. You can enter it manually.';
            }

            return response()->json($response);
        }

        return response()->json(['error' => 'No file uploaded'], 400);
    }

    public function transcribe(Request $request)
    {
        $validated = Validator::make($request->all(), [
            'url' => 'required|string',
        ])->validate();

        $fileSource = null;
        $filePath = $this->resolveUploadedFilePath($validated['url']);
        if ($filePath && File::exists($filePath)) {
            $fileSource = [
                'path' => $filePath,
                'cleanup' => false,
            ];
        } else {
            $fileSource = $this->createTemporaryAudioFileFromUrl($validated['url']);
        }

        if (!$fileSource || !File::exists($fileSource['path'])) {
            return response()->json([
                'success' => false,
                'message' => 'Audio file not found or could not be downloaded.',
            ], 404);
        }

        $transcript = null;

        foreach ($this->getGeminiApiKeys() as $index => $apiKey) {
            try {
                $uploadedFile = $this->uploadAudioToGemini($fileSource['path'], $apiKey);
                if (!$uploadedFile) {
                    continue;
                }

                $transcript = $this->requestTranscriptFromGemini(
                    $uploadedFile['uri'],
                    $uploadedFile['mime_type'],
                    $apiKey
                );

                if ($transcript !== null) {
                    break;
                }
            } catch (Throwable $e) {
                Log::warning("Gemini audio transcription attempt failed for key #{$index}.", [
                    'message' => $e->getMessage(),
                ]);
            }
        }

        if (($fileSource['cleanup'] ?? false) === true && File::exists($fileSource['path'])) {
            @unlink($fileSource['path']);
        }

        $response = [
            'success' => true,
            'url' => $validated['url'],
            'transcript' => $transcript,
        ];

        if ($transcript === null) {
            $response['transcription_warning'] = 'Transcript generation is unavailable. You can enter it manually.';
        }

        return response()->json($response);
    }

    public function destroy(Request $request)
    {
        $validated = $request->validate([
            'url' => 'required|string',
        ]);

        $filePath = $this->resolveUploadedFilePath($validated['url']);
        if (!$filePath) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid uploaded file URL.',
            ], 422);
        }

        if (File::exists($filePath)) {
            File::delete($filePath);
        }

        return response()->json([
            'success' => true,
            'message' => 'Uploaded file deleted successfully.',
        ]);
    }
}
