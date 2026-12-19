<?php

namespace App\Http\Controllers;

use App\Services\AiApiKeyManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class AiApiKeyController extends Controller
{
    private const PROVIDERS = ['gemini', 'openai'];

    public function index(Request $request, AiApiKeyManager $manager): JsonResponse
    {
        if ($response = $this->adminOnly($request)) {
            return $response;
        }

        return response()->json(['providers' => $manager->providers()]);
    }

    public function store(Request $request, string $provider, AiApiKeyManager $manager): JsonResponse
    {
        if ($response = $this->adminOnly($request)) {
            return $response;
        }
        if (!$this->isSupportedProvider($provider)) {
            return response()->json(['message' => 'Unsupported AI provider.'], 404);
        }

        $validated = $request->validate([
            'key' => ['required', 'string', 'max:4096'],
        ]);
        $key = trim($validated['key']);
        if ($key === '') {
            return response()->json(['message' => 'The API key cannot be empty.'], 422);
        }

        $manager->addKey($provider, $key);

        return response()->json([
            'message' => 'API key saved securely.',
            'providers' => $manager->providers(),
        ]);
    }

    public function models(Request $request, string $provider, AiApiKeyManager $manager): JsonResponse
    {
        if ($response = $this->adminOnly($request)) {
            return $response;
        }
        if (!$this->isSupportedProvider($provider)) {
            return response()->json(['message' => 'Unsupported AI provider.'], 404);
        }

        $keys = $manager->getKeys($provider);
        if (!$keys) {
            return response()->json(['message' => 'Add an API key before loading models.'], 422);
        }

        foreach ($keys as $key) {
            try {
                $response = $provider === 'gemini'
                    ? Http::timeout(20)->withHeaders(['x-goog-api-key' => $key])
                        ->get('https://generativelanguage.googleapis.com/v1beta/models')
                    : Http::timeout(20)->withToken($key)
                        ->get('https://api.openai.com/v1/models');

                if (!$response->successful()) {
                    Log::warning('AI provider model listing failed.', [
                        'provider' => $provider,
                        'status' => $response->status(),
                    ]);
                    continue;
                }

                $models = collect(data_get($response->json(), $provider === 'gemini' ? 'models' : 'data', []))
                    ->map(function (array $model) use ($provider) {
                        $id = $provider === 'gemini'
                            ? preg_replace('#^models/#', '', (string) ($model['name'] ?? ''))
                            : (string) ($model['id'] ?? '');

                        if ($provider === 'gemini') {
                            $methods = $model['supportedGenerationMethods'] ?? [];
                            if (!in_array('generateContent', $methods, true)) {
                                return null;
                            }
                        } elseif (
                            !preg_match('/^(gpt-|o[134](?:-|$))/', $id)
                            || preg_match('/(audio|transcribe|embedding|image|realtime|tts)/i', $id)
                        ) {
                            return null;
                        }

                        return $id !== '' ? ['id' => $id, 'name' => $id] : null;
                    })
                    ->filter()
                    ->unique('id')
                    ->sortBy('id')
                    ->values();

                return response()->json(['models' => $models]);
            } catch (\Throwable $exception) {
                Log::warning('AI provider model listing request failed.', ['provider' => $provider]);
            }
        }

        return response()->json(['message' => 'Unable to load models from the AI provider.'], 502);
    }

    public function updateModel(Request $request, string $provider, AiApiKeyManager $manager): JsonResponse
    {
        if ($response = $this->adminOnly($request)) {
            return $response;
        }
        if (!$this->isSupportedProvider($provider)) {
            return response()->json(['message' => 'Unsupported AI provider.'], 404);
        }

        $validated = $request->validate([
            'model' => ['required', 'string', 'max:120', 'regex:/^[A-Za-z0-9][A-Za-z0-9._:-]*$/'],
        ]);

        $manager->saveModel($provider, $validated['model']);

        return response()->json([
            'message' => 'AI model saved.',
            'providers' => $manager->providers(),
        ]);
    }

    public function test(Request $request, string $provider, AiApiKeyManager $manager): JsonResponse
    {
        if ($response = $this->adminOnly($request)) {
            return $response;
        }
        if (!$this->isSupportedProvider($provider)) {
            return response()->json(['message' => 'Unsupported AI provider.'], 404);
        }

        $validated = $request->validate([
            'model' => ['required', 'string', 'max:120', 'regex:/^[A-Za-z0-9][A-Za-z0-9._:-]*$/'],
            'text' => ['required', 'string', 'max:3000'],
        ]);
        $keys = $manager->getKeys($provider);
        if (!$keys) {
            return response()->json(['message' => 'Add an API key before testing the model.'], 422);
        }

        foreach ($keys as $key) {
            try {
                if ($provider === 'gemini') {
                    $response = Http::timeout(30)
                        ->withHeaders(['x-goog-api-key' => $key])
                        ->post(
                            'https://generativelanguage.googleapis.com/v1beta/models/'
                                . rawurlencode($validated['model']) . ':generateContent',
                            [
                                'contents' => [[
                                    'parts' => [[
                                        'text' => "Translate the following text into Vietnamese. Return only the translation:\n\n"
                                            . $validated['text'],
                                    ]],
                                ]],
                            ]
                        );
                    $translation = data_get($response->json(), 'candidates.0.content.parts.0.text');
                } else {
                    $response = Http::timeout(30)
                        ->withToken($key)
                        ->post('https://api.openai.com/v1/chat/completions', [
                            'model' => $validated['model'],
                            'messages' => [
                                [
                                    'role' => 'system',
                                    'content' => 'Translate the user text into Vietnamese. Return only the translation.',
                                ],
                                ['role' => 'user', 'content' => $validated['text']],
                            ],
                        ]);
                    $translation = data_get($response->json(), 'choices.0.message.content');
                }

                if ($response->successful() && is_string($translation) && trim($translation) !== '') {
                    return response()->json(['translation' => trim($translation)]);
                }

                Log::warning('AI provider translation test failed.', [
                    'provider' => $provider,
                    'model' => $validated['model'],
                    'status' => $response->status(),
                ]);
            } catch (\Throwable $exception) {
                Log::warning('AI provider translation test request failed.', [
                    'provider' => $provider,
                    'model' => $validated['model'],
                ]);
            }
        }

        return response()->json(['message' => 'The provider could not complete the test request.'], 502);
    }

    public function destroy(
        Request $request,
        string $provider,
        string $id,
        AiApiKeyManager $manager
    ): JsonResponse {
        if ($response = $this->adminOnly($request)) {
            return $response;
        }
        if (!$this->isSupportedProvider($provider)) {
            return response()->json(['message' => 'Unsupported AI provider.'], 404);
        }
        if (!$manager->removeKey($provider, $id)) {
            return response()->json(['message' => 'API key not found.'], 404);
        }

        return response()->json([
            'message' => 'API key removed.',
            'providers' => $manager->providers(),
        ]);
    }

    private function adminOnly(Request $request): ?JsonResponse
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        return null;
    }

    private function isSupportedProvider(string $provider): bool
    {
        return in_array($provider, self::PROVIDERS, true);
    }
}
