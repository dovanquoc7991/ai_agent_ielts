<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\VocabularyImportRequest;
use App\Services\Vocabulary\WordCsvService;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** CSV import (dry run or commit) and export of the word bank. The upload is read from its temp path and never stored. */
class VocabularyImportController extends Controller
{
    public function __construct(private readonly WordCsvService $csv) {}

    /** HTTP import always creates DRAFT words; only the seeder publishes (service `$publish`). */
    public function import(VocabularyImportRequest $request): JsonResponse
    {
        $dryRun = $request->dryRun();
        $report = $this->csv->import($request->file('file')->getRealPath(), $dryRun, $request->user(), $request);

        return response()->json(['data' => $report], $dryRun ? 200 : 201)->header('Cache-Control', 'no-store, private');
    }

    public function export(AdminActionRequest $request): StreamedResponse
    {
        $filters = array_filter([
            'status' => in_array($request->query('status'), ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED'], true) ? $request->query('status') : null,
            'topic' => is_string($request->query('topic')) && preg_match('/^[a-z0-9-]{1,60}$/', $request->query('topic')) ? $request->query('topic') : null,
        ]);
        AuditLogger::record('vocab_export.downloaded', $request->user(), $request, $filters);

        return response()->streamDownload(function () use ($filters) {
            $out = fopen('php://output', 'w');
            foreach ($this->csv->exportRows($filters) as $row) {
                fputcsv($out, $row, ',', '"', '');
            }
            fclose($out);
        }, 'vocabulary-export-'.now()->format('Ymd').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store, private']);
    }
}
