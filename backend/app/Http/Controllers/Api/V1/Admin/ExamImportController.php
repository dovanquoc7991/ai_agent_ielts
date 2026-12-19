<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ExamImportConvertRequest;
use App\Http\Requests\Api\V1\Admin\ExamImportRequest;
use App\Services\Exams\ExamImportService;
use Illuminate\Http\JsonResponse;

/** Reading/Listening fast import (docs/architecture/EXAM_IMPORT.md). Answer keys are in the bodies: never cached. */
class ExamImportController extends Controller
{
    public function __construct(private readonly ExamImportService $import) {}

    public function convert(ExamImportConvertRequest $request): JsonResponse
    {
        // Reference parts are read tolerantly (unknown fields ignored), so the raw input is used after the cap checks.
        $draft = $this->import->convert(
            $request->input('skill'), (string) $request->input('module', 'BOTH'), array_values((array) $request->input('parts')),
            (array) $request->input('type_overrides', []), (array) $request->input('client_warnings', []),
        );

        return response()->json(['data' => $draft])->header('Cache-Control', 'no-store, private');
    }

    public function store(ExamImportRequest $request): JsonResponse
    {
        $result = $this->import->commit($request->validated(), $request->user(), $request);

        return response()->json(['data' => $result], $result['dry_run'] ? 200 : 201)->header('Cache-Control', 'no-store, private');
    }
}
