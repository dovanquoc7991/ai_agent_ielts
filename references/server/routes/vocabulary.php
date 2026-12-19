<?php

use App\Http\Controllers\Vocabulary\AdminVocabularyAiController;
use App\Http\Controllers\Vocabulary\AdminVocabularyController;
use App\Http\Controllers\Vocabulary\VocabularyController;
use Illuminate\Support\Facades\Route;

/*
| Vocabulary module. Loaded from routes/api.php, so every path here is under /api.
| Admin authorization (role === 'admin') is enforced inside the admin controllers.
*/

Route::middleware(['auth:sanctum', 'check.token.expiry'])->group(function () {
    // Admin: AI helpers (no DB writes). Registered before {id} routes.
    Route::post('/admin/vocabularies/ai/generate', [AdminVocabularyAiController::class, 'generate']);
    Route::post('/admin/vocabularies/ai/example', [AdminVocabularyAiController::class, 'example']);
    Route::post('/admin/vocabularies/ai/translate', [AdminVocabularyAiController::class, 'translate']);

    // Admin: CRUD
    Route::get('/admin/vocabularies', [AdminVocabularyController::class, 'index']);
    Route::post('/admin/vocabularies', [AdminVocabularyController::class, 'store']);
    Route::get('/admin/vocabularies/{id}', [AdminVocabularyController::class, 'show'])->whereNumber('id');
    Route::put('/admin/vocabularies/{id}', [AdminVocabularyController::class, 'update'])->whereNumber('id');
    Route::delete('/admin/vocabularies/{id}', [AdminVocabularyController::class, 'destroy'])->whereNumber('id');
    Route::patch('/admin/vocabularies/{id}/status', [AdminVocabularyController::class, 'updateStatus'])->whereNumber('id');

    // Student (any authenticated role). Static paths before {id}.
    Route::get('/vocabularies/topics', [VocabularyController::class, 'topics']);
    Route::put('/vocabularies/examples/{exampleId}/favorite', [VocabularyController::class, 'favoriteExample'])->whereNumber('exampleId');
    Route::get('/vocabularies', [VocabularyController::class, 'index']);
    Route::get('/vocabularies/{id}', [VocabularyController::class, 'show'])->whereNumber('id');
    Route::put('/vocabularies/{id}/state', [VocabularyController::class, 'updateState'])->whereNumber('id');
});
