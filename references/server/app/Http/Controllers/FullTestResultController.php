<?php

namespace App\Http\Controllers;

use App\Models\FullTestResult;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class FullTestResultController extends Controller
{
    /**
     * Lưu kết quả của một bài full test.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function store(Request $request)
    {
        $validatedData = $request->validate([
            'full_test_id' => ['required', Rule::exists('full_tests', 'id')],
            'score' => ['required', 'numeric', 'min:0', 'max:9'],
        ]);

        $result = FullTestResult::create([
            'user_id' => Auth::id(),
            'full_test_id' => $validatedData['full_test_id'],
            'score' => $validatedData['score'],
        ]);

        return response()->json([
            'message' => 'Full test result saved successfully.',
            'data' => $result,
        ], 201);
    }

    /**
     * Lấy kết quả gần nhất của user cho một bài full test.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function getLatestResult(Request $request)
    {
        $validatedData = $request->validate([
            'full_test_id' => ['required', Rule::exists('full_tests', 'id')],
        ]);

        $userId = Auth::id();
        $fullTestId = $validatedData['full_test_id'];

        $latestResult = FullTestResult::where('user_id', $userId)
            ->where('full_test_id', $fullTestId)
            ->latest() // Tương đương orderBy('created_at', 'desc')
            ->first();

        return response()->json(data: $latestResult);
    }

    /**
     * Lấy toàn bộ lịch sử làm bài của user cho một full test.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function getHistory(Request $request)
    {
        $validatedData = $request->validate([
            'full_test_id' => ['required', Rule::exists('full_tests', 'id')],
        ]);

        $userId = Auth::id();
        $fullTestId = $validatedData['full_test_id'];

        $history = FullTestResult::where('user_id', $userId)
            ->where('full_test_id', $fullTestId)
            ->orderByDesc('created_at')
            ->get();

        return response()->json(data: $history);
    }
}
