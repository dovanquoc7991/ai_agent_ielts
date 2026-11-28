<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Models\Faq;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class FaqController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $v = $request->validate(['scope' => ['nullable', 'string', Rule::in(Faq::SCOPES)]]);

        $faqs = Faq::query()->active()
            ->when($v['scope'] ?? null, fn ($q, $s) => $q->where('scope', $s))
            ->orderBy('sort_order')->orderBy('id')
            ->get();

        return response()->json(['data' => $faqs->map(fn (Faq $f) => [
            'id' => $f->id, 'question' => $f->question, 'answer' => $f->answer, 'scope' => $f->scope, 'sort_order' => $f->sort_order,
        ])->values()]);
    }
}
