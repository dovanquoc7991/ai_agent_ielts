<?php

namespace App\Http\Controllers\Vocabulary;

use App\Http\Controllers\Controller;
use App\Models\Vocabulary;
use App\Services\Vocabulary\VocabularyAiException;
use App\Services\Vocabulary\VocabularyAiService;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * AI helpers for the admin vocabulary editor. None of these endpoints write to the database.
 */
class AdminVocabularyAiController extends Controller
{
    public function __construct(private readonly VocabularyAiService $ai)
    {
    }

    public function generate(Request $request): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $this->normalizeLevel($request);
        $data = $request->validate([
            'term' => ['required', 'string', 'max:255'],
            'examples_count' => ['nullable', 'integer', 'min:1', 'max:10'],
            'level' => ['nullable', Rule::in(Vocabulary::LEVELS)],
            'topic' => ['nullable', 'string', 'max:255'],
            'instructions' => ['nullable', 'string', 'max:1000'],
        ]);

        return $this->guard(fn () => ['vocabulary' => $this->ai->generateEntry($data)]);
    }

    public function example(Request $request): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $this->normalizeLevel($request);
        $data = $request->validate([
            'term' => ['required', 'string', 'max:255'],
            'level' => ['nullable', Rule::in(Vocabulary::LEVELS)],
            'topic' => ['nullable', 'string', 'max:255'],
            'mode' => ['required', Rule::in(['regenerate', 'improve', 'more'])],
            'sentence' => ['nullable', 'required_if:mode,improve', 'string', 'max:2000'],
            'count' => ['nullable', 'integer', 'min:1', 'max:5'],
            'existing_sentences' => ['nullable', 'array', 'max:50'],
            'existing_sentences.*' => ['nullable', 'string', 'max:2000'],
        ]);

        return $this->guard(fn () => ['examples' => $this->ai->generateExamples($data)]);
    }

    public function translate(Request $request): JsonResponse
    {
        if ($denied = $this->adminOnly($request)) {
            return $denied;
        }

        $data = $request->validate([
            'term' => ['required', 'string', 'max:255'],
            'sentences' => ['required', 'array', 'min:1', 'max:30'],
            'sentences.*' => ['required', 'string', 'max:2000'],
        ]);

        return $this->guard(fn () => ['translations' => $this->ai->translate($data['term'], $data['sentences'])]);
    }

    private function guard(Closure $callback): JsonResponse
    {
        try {
            return response()->json($callback());
        } catch (VocabularyAiException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }
    }

    private function normalizeLevel(Request $request): void
    {
        $level = $request->input('level');
        if (is_string($level)) {
            $level = strtoupper(trim($level));
            $request->merge(['level' => $level === '' ? null : $level]);
        }
    }

    private function adminOnly(Request $request): ?JsonResponse
    {
        if ($request->user()?->role !== 'admin') {
            return response()->json(['message' => 'You are not authorized to perform this action.'], 403);
        }

        return null;
    }
}
