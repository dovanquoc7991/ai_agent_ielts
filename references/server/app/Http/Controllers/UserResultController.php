<?php
namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use App\Models\Result;

class UserResultController extends Controller
{
    public function sectionResultsSummary(Request $request)
    {
        $user = Auth::user();
        $sectionIDs = $request->query('sectionIDs', '');

        if (!is_string($sectionIDs) || trim($sectionIDs) === '') {
            return response()->json(['sections' => []]);
        }

        $ids = collect(explode(',', $sectionIDs))
            ->map(fn ($value) => (int) trim($value))
            ->filter(fn ($value) => $value > 0)
            ->values()
            ->all();

        if ($ids === []) {
            return response()->json(['sections' => []]);
        }

        $results = Result::where('user_id', $user->id)
            ->whereIn('section_id', $ids)
            ->orderByDesc('created_at')
            ->get(['id', 'section_id', 'correct_count', 'total', 'created_at']);

        $summary = [];

        foreach ($results as $result) {
            $sectionId = (int) $result->section_id;
            if (isset($summary[$sectionId])) {
                continue;
            }

            $summary[$sectionId] = [
                'section_id' => $sectionId,
                'has_attempted' => true,
                'correctCount' => $result->correct_count,
                'total' => $result->total,
                'createdAt' => $result->created_at ? $result->created_at->toIso8601String() : null,
            ];
        }

        return response()->json([
            'sections' => array_values($summary),
        ]);
    }

    public function lastResult(Request $request)
    {
        \Log::info('API /user/last-result called', [
            'user_id' => Auth::id(),
            'sectionID' => $request->query('sectionID')
        ]);
        $user = Auth::user();
        $sectionID = $request->query('sectionID');

        if (!$sectionID) {
            return response()->json(['error' => 'Missing sectionID'], 400);
        }

        $result = Result::where('user_id', $user->id)
            ->where('section_id', $sectionID)
            ->orderBy('created_at', 'desc')
            ->first();

        if (!$result) {
            return response('', 204);
        }

        return response()->json([
            'correctCount' => $result->correct_count,
            'total' => $result->total,
            'answers' => $result->answers,
        ]);
    }

    public function results(Request $request)
    {
        \Log::info('API /user/results called', [
            'user_id' => Auth::id(),
            'sectionID' => $request->query('sectionID')
        ]);

        $user = Auth::user();
        $sectionID = $request->query('sectionID');

        if (!$sectionID) {
            return response()->json(['error' => 'Missing sectionID'], 400);
        }

        $results = Result::where('user_id', $user->id)
            ->where('section_id', $sectionID)
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json(
            $results->map(function ($result) {
                return [
                    'id' => $result->id,
                    'correctCount' => $result->correct_count,
                    'total' => $result->total,
                    'answers' => $result->answers,
                    'createdAt' => $result->created_at ? $result->created_at->toIso8601String() : null,
                ];
            })
        );
    }

    public function deleteResult(Request $request, Result $result)
    {
        \Log::info('API DELETE /user/results/{result} called', [
            'user_id' => Auth::id(),
            'result_id' => $result->id,
        ]);

        if ($result->user_id !== Auth::id()) {
            return response()->json(['error' => 'Not found'], 404);
        }

        $result->delete();

        return response()->json(['deleted' => true]);
    }

    public function saveResult(Request $request)
{

    \Log::info('API /user/save-result called', [
            'user_id' => Auth::id(),
            'sectionID' => $request->input('sectionID')
        ]);
    $user = Auth::user();
    $sectionID = $request->input('sectionID');
    $correctCount = $request->input('correctCount');
    $total = $request->input('total');
    $answers = $request->input('answers');

    if (!$sectionID || $correctCount === null || $total === null) {
        return response()->json(['error' => 'Missing data'], 400);
    }

    // Lưu kết quả mới
    $result = Result::create([
        'user_id' => $user->id,
        'section_id' => $sectionID,
        'correct_count' => $correctCount,
        'total' => $total,
        'answers' => $answers,
    ]);

    return response()->json(['success' => true, 'result_id' => $result->id]);
}
}
