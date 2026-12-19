<?php

use App\Http\Controllers\PostController;
use App\Http\Controllers\ExamController;
use App\Http\Controllers\FeedbackController; // Thêm dòng này
use App\Http\Controllers\AudioController;
use App\Http\Controllers\ImageUploadController;
use App\Http\Controllers\AIController;
use App\Http\Controllers\FlashcardController;
use App\Http\Controllers\AdminSettingController;
use App\Http\Controllers\HomeVisitController;
use App\Http\Controllers\GoogleClassroomController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\FullTestBackgroundImageController;
use App\Http\Controllers\AiApiKeyController;


require __DIR__.'/auth.php';
require __DIR__.'/exam.php';
require __DIR__.'/stat.php';
require __DIR__.'/userStories.php';
require __DIR__.'/vocabulary.php';

Route::apiResource('posts', PostController::class)->middleware(['auth:sanctum', 'check.token.expiry']);

Route::get('/settings/home', [AdminSettingController::class, 'showHomeSettings']);
Route::get('/settings/speaking-default-image', [AdminSettingController::class, 'showSpeakingDefaultImage']);

// Upload Audio Route
    Route::post('/upload/image', [ImageUploadController::class, 'upload']);
    Route::post('/ai/flashcards', [AIController::class, 'generateFlashcards']);
    Route::post('/writing/submit', [AIController::class, 'gradeWriting'])->middleware(['auth:sanctum', 'check.token.expiry']);


Route::middleware(['auth:sanctum', 'check.token.expiry'])->group(function () {
    Route::get('/admin/ai-api-keys', [AiApiKeyController::class, 'index']);
    Route::get('/admin/ai-api-keys/{provider}/models', [AiApiKeyController::class, 'models']);
    Route::put('/admin/ai-api-keys/{provider}/model', [AiApiKeyController::class, 'updateModel']);
    Route::post('/admin/ai-api-keys/{provider}/test', [AiApiKeyController::class, 'test']);
    Route::post('/admin/ai-api-keys/{provider}', [AiApiKeyController::class, 'store']);
    Route::delete('/admin/ai-api-keys/{provider}/{id}', [AiApiKeyController::class, 'destroy']);

    // Notifications
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/{notification}/read', [NotificationController::class, 'markAsRead']);
    Route::patch('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);

    // Upload Audio Route
    Route::post('/upload/audio', [AudioController::class, 'store']);
    Route::post('/upload/audio/transcribe', [AudioController::class, 'transcribe']);
    Route::delete('/upload/audio', [AudioController::class, 'destroy']);

    // Full Test Route
    Route::post('/full-tests/reading', [ExamController::class, 'storeFullReadingTest']);
    Route::post('/full-tests/listening', [ExamController::class, 'storeFullListeningTest']);
    Route::get('/full-tests/reading', [ExamController::class, 'listFullReadingTests']);
    Route::get('/full-tests/listening', [ExamController::class, 'listFullListeningTests']);
    Route::get('/full-tests/{id}/parts', [ExamController::class, 'getPartsOfFullTest']);
    Route::delete('/full-tests/{id}', [ExamController::class, 'deleteFullTest']);
    Route::get('/full-tests/{id}', [ExamController::class, 'getFullTest']);
    Route::put('/full-tests/{id}', [ExamController::class, 'updateFullTest']);
    Route::get('/settings/full-test-default-image', [AdminSettingController::class, 'showFullTestDefaultImage']);
    Route::put('/settings/full-test-default-image', [AdminSettingController::class, 'updateFullTestDefaultImage']);
    Route::put('/settings/home', [AdminSettingController::class, 'updateHomeSettings']);
    Route::get('/full-test-background-images', [FullTestBackgroundImageController::class, 'index']);
    Route::post('/full-test-background-images', [FullTestBackgroundImageController::class, 'store']);
    Route::delete('/full-test-background-images/{id}', [FullTestBackgroundImageController::class, 'destroy']);

    // Google Classroom integration
    Route::post('/google-classroom/connect', [GoogleClassroomController::class, 'connect']);
    Route::get('/google-classroom/status', [GoogleClassroomController::class, 'status']);
    Route::delete('/google-classroom/disconnect', [GoogleClassroomController::class, 'disconnect']);
    Route::get('/google-classroom/courses', [GoogleClassroomController::class, 'courses']);
    Route::get('/google-classroom/courses/{courseId}/coursework', [GoogleClassroomController::class, 'coursework']);
    Route::get('/google-classroom/courses/{courseId}/coursework/{courseWorkId}/submissions', [GoogleClassroomController::class, 'submissions']);
    Route::post('/google-classroom/sync', [GoogleClassroomController::class, 'sync']);

    // Feedback Routes
    Route::post('/feedback', [FeedbackController::class, 'store']);
    Route::get('/feedback', [FeedbackController::class, 'index']);
    Route::put('/feedback/{feedback}/status', [FeedbackController::class, 'updateStatus']);
    Route::delete('/feedback/{feedback}', [FeedbackController::class, 'destroy']);

    // Home visits
    Route::get('/user/home-visits', [HomeVisitController::class, 'index']);
    Route::get('/admin/home-visits', [HomeVisitController::class, 'adminIndex']);
    Route::get('/admin/home-visits/{user}', [HomeVisitController::class, 'adminUserIndex']);

    // Flashcards
    Route::get('/flashcards', [FlashcardController::class, 'index']);
    Route::post('/flashcards', [FlashcardController::class, 'store']);
    Route::patch('/flashcards/{id}', [FlashcardController::class, 'update']);
    Route::delete('/flashcards/{id}', [FlashcardController::class, 'destroy']);
});

Route::get('/google-classroom/callback', [GoogleClassroomController::class, 'callback']);
