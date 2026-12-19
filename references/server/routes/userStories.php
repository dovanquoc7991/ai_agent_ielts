<?php
use App\Http\Controllers\UserResultController;
use App\Http\Controllers\FullTestResultController;
use App\Http\Controllers\HomeVisitController;

Route::middleware(['auth:sanctum', 'check.token.expiry'])->get('/user/last-result', [UserResultController::class, 'lastResult']);   
Route::middleware(['auth:sanctum', 'check.token.expiry'])->get('/user/section-results-summary', [UserResultController::class, 'sectionResultsSummary']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->get('/user/results', [UserResultController::class, 'results']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->delete('/user/results/{result}', [UserResultController::class, 'deleteResult']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->post('/user/save-result', [UserResultController::class, 'saveResult']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->post('/user/save-full-test-result', [FullTestResultController::class, 'store']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->get('/user/last-full-test-result', [FullTestResultController::class, 'getLatestResult']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->get('/user/full-test-results', [FullTestResultController::class, 'getHistory']);
Route::middleware(['auth:sanctum', 'check.token.expiry'])->get('/user/home-visits', [HomeVisitController::class, 'index']);
