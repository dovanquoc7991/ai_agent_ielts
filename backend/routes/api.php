<?php

use App\Enums\SocialProvider;
use App\Http\Controllers\Api\V1\Account\DashboardController;
use App\Http\Controllers\Api\V1\Account\OnboardingController;
use App\Http\Controllers\Api\V1\Account\PaymentTransactionController;
use App\Http\Controllers\Api\V1\Account\PlanController;
use App\Http\Controllers\Api\V1\Account\ProfileController;
use App\Http\Controllers\Api\V1\Account\SessionController;
use App\Http\Controllers\Api\V1\Account\SocialAccountController;
use App\Http\Controllers\Api\V1\Account\SubscriptionController;
use App\Http\Controllers\Api\V1\Admin\AiSettingsController;
use App\Http\Controllers\Api\V1\Admin\AuditLogController as AdminAuditLogController;
use App\Http\Controllers\Api\V1\Admin\ContactMessageController as AdminContactMessageController;
use App\Http\Controllers\Api\V1\Admin\CourseController as AdminCourseController;
use App\Http\Controllers\Api\V1\Admin\EventController as AdminEventController;
use App\Http\Controllers\Api\V1\Admin\ExamAttemptController as AdminExamAttemptController;
use App\Http\Controllers\Api\V1\Admin\ExamBundleController as AdminExamBundleController;
use App\Http\Controllers\Api\V1\Admin\ExamBundleGrantController as AdminExamBundleGrantController;
use App\Http\Controllers\Api\V1\Admin\ExamImportController as AdminExamImportController;
use App\Http\Controllers\Api\V1\Admin\ExamPartController as AdminExamPartController;
use App\Http\Controllers\Api\V1\Admin\ExamSetController as AdminExamSetController;
use App\Http\Controllers\Api\V1\Admin\ExamVersionController as AdminExamVersionController;
use App\Http\Controllers\Api\V1\Admin\FaqController as AdminFaqController;
use App\Http\Controllers\Api\V1\Admin\MediaController as AdminMediaController;
use App\Http\Controllers\Api\V1\Admin\OverviewController as AdminOverviewController;
use App\Http\Controllers\Api\V1\Admin\PassageController as AdminPassageController;
use App\Http\Controllers\Api\V1\Admin\PingController as AdminPingController;
use App\Http\Controllers\Api\V1\Admin\QuestionGroupController as AdminQuestionGroupController;
use App\Http\Controllers\Api\V1\Admin\RefundRequestController as AdminRefundRequestController;
use App\Http\Controllers\Api\V1\Admin\ScheduleController as AdminScheduleController;
use App\Http\Controllers\Api\V1\Admin\SettingsController as AdminSettingsController;
use App\Http\Controllers\Api\V1\Admin\SpeakingEvaluationController as AdminSpeakingEvaluationController;
use App\Http\Controllers\Api\V1\Admin\UserController as AdminUserController;
use App\Http\Controllers\Api\V1\Admin\VocabularyAiController as AdminVocabularyAiController;
use App\Http\Controllers\Api\V1\Admin\VocabularyPackController as AdminVocabularyPackController;
use App\Http\Controllers\Api\V1\Admin\VocabularySpellPoolController as AdminVocabularySpellPoolController;
use App\Http\Controllers\Api\V1\Admin\VocabularyStationController as AdminVocabularyStationController;
use App\Http\Controllers\Api\V1\Admin\VocabularyTopicController as AdminVocabularyTopicController;
use App\Http\Controllers\Api\V1\Admin\VocabularyWordController as AdminVocabularyWordController;
use App\Http\Controllers\Api\V1\Admin\WritingEvaluationController as AdminWritingEvaluationController;
use App\Http\Controllers\Api\V1\Auth\CurrentSessionController;
use App\Http\Controllers\Api\V1\Auth\EmailVerificationController;
use App\Http\Controllers\Api\V1\Auth\LoginController;
use App\Http\Controllers\Api\V1\Auth\LogoutController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\Auth\RegisterController;
use App\Http\Controllers\Api\V1\Auth\SocialAuthController;
use App\Http\Controllers\Api\V1\Billing\CheckoutController;
use App\Http\Controllers\Api\V1\Bundles\BundleController;
use App\Http\Controllers\Api\V1\Exams\AttemptController;
use App\Http\Controllers\Api\V1\Exams\AttemptMediaController;
use App\Http\Controllers\Api\V1\Exams\ExamCatalogController;
use App\Http\Controllers\Api\V1\Exams\ProgressController;
use App\Http\Controllers\Api\V1\Exams\RecordingController;
use App\Http\Controllers\Api\V1\Exams\WritingEvaluationController;
use App\Http\Controllers\Api\V1\GamificationController;
use App\Http\Controllers\Api\V1\LeaderboardController;
use App\Http\Controllers\Api\V1\Public\ContactController;
use App\Http\Controllers\Api\V1\Public\FaqController;
use App\Http\Controllers\Api\V1\Public\SettingsController;
use App\Http\Controllers\Api\V1\Public\SitemapController;
use App\Http\Controllers\Api\V1\Schedule\CourseController;
use App\Http\Controllers\Api\V1\Schedule\ScheduleController;
use App\Http\Controllers\Api\V1\Schedule\StudySessionController;
use App\Http\Controllers\Api\V1\Vocabulary\AchievementController;
use App\Http\Controllers\Api\V1\Vocabulary\DeckController as VocabularyDeckController;
use App\Http\Controllers\Api\V1\Vocabulary\DeckStepController;
use App\Http\Controllers\Api\V1\Vocabulary\GameController;
use App\Http\Controllers\Api\V1\Vocabulary\MyWordController;
use App\Http\Controllers\Api\V1\Vocabulary\ReviewController as VocabularyReviewController;
use App\Http\Controllers\Api\V1\Vocabulary\SettingsController as VocabularySettingsController;
use App\Http\Controllers\Api\V1\Vocabulary\SpellingController;
use App\Http\Controllers\Api\V1\Vocabulary\VocabGroupController as VocabularyGroupController;
use App\Http\Controllers\Api\V1\Vocabulary\WordBankController;
use App\Http\Controllers\HealthController;
use Illuminate\Http\Middleware\SetCacheHeaders;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

// Unversioned liveness probe: no DB, no session, no throttle.
Route::get('/health', HealthController::class)
    ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class, ThrottleRequests::class.':api']);

Route::prefix('v1')->group(function () {
    Route::get('/settings/public', SettingsController::class);
    Route::get('/faqs', FaqController::class);
    Route::get('/sitemap-data', [SitemapController::class, 'data']);
    Route::post('/contact', [ContactController::class, 'store'])->middleware('throttle:contact');

    // --- Auth (Sanctum SPA cookie mode; CSRF enforced for stateful origins) ---
    Route::prefix('auth')->group(function () {
        Route::post('/register', RegisterController::class)->middleware('throttle:register');
        Route::post('/login', LoginController::class)->middleware('throttle.login');
        // Public session probe: always 200 `{data: User|null}`; own 120/min limiter instead of the global limit.
        Route::get('/session', CurrentSessionController::class)
            ->withoutMiddleware([ThrottleRequests::class.':api'])
            ->middleware('throttle:session-probe');
        Route::post('/logout', LogoutController::class);
        Route::post('/forgot-password', [PasswordResetController::class, 'forgot'])->middleware('throttle:forgot');
        Route::post('/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:reset');
        Route::post('/email/verify/{id}/{hash}', [EmailVerificationController::class, 'verify'])
            ->middleware(['signed:relative', 'throttle:verification'])
            ->where('id', '[0-9]{1,18}')->where('hash', '[a-f0-9]{40}')
            ->name('verification.verify');
        Route::post('/email/resend', [EmailVerificationController::class, 'resend'])
            ->middleware(['auth:sanctum', 'account.active', 'throttle:resend']);

        // Google / Facebook sign-in (ADR-012): top-level browser navigations, so they always use the web session
        // (the provider callback carries no SPA Origin/Referer for Sanctum's stateful check). GET only; always redirect.
        Route::get('/{provider}/redirect', [SocialAuthController::class, 'redirect'])
            ->where('provider', SocialProvider::routePattern())
            ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class])
            ->middleware(['web', 'throttle:social-auth']);
        Route::get('/{provider}/callback', [SocialAuthController::class, 'callback'])
            ->where('provider', SocialProvider::routePattern())
            ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class])
            ->middleware(['web', 'throttle:social-auth']);
    });

    // Signed media stream (Sprint 8): the signature, not a session, authorizes it (audio element and Range requests).
    // Own limiter; the global limit would break seeking. Issued only by POST /attempts/{id}/media/{mediaId}/grant.
    Route::get('/attempts/{id}/media/{mediaId}/stream', [AttemptMediaController::class, 'stream'])
        ->where('id', '[A-Za-z0-9]{26}')->where('mediaId', '[A-Za-z0-9]{26}')
        ->withoutMiddleware([ThrottleRequests::class.':api'])
        ->middleware(['signed:relative', 'throttle:exam-stream'])
        ->name('api.attempts.media.stream');

    // Signed recording stream (Sprint 11): the signature authorizes it (audio element and Range requests). Issued only by
    // GET /recordings/{id}/playback (owner) and GET /admin/recordings/{id}/playback (admin, audited).
    Route::get('/recordings/{id}/stream', [RecordingController::class, 'stream'])
        ->where('id', '[A-Za-z0-9]{26}')
        ->withoutMiddleware([ThrottleRequests::class.':api'])
        ->middleware(['signed:relative', 'throttle:exam-stream'])
        ->name('api.recordings.stream');

    // --- Authenticated customer area ---
    Route::middleware(['auth:sanctum', 'account.active'])->group(function () {
        Route::post('/billing/checkout', CheckoutController::class)->middleware('throttle:billing-checkout');
        // --- Exam bundles (ADR-023): shop, free trial claim, my grants ---
        Route::get('/bundles', [BundleController::class, 'index']);
        Route::get('/bundles/{slug}', [BundleController::class, 'show'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
        Route::post('/bundles/{slug}/claim', [BundleController::class, 'claim'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*')->middleware('throttle:billing-checkout');
        Route::post('/bundles/{slug}/purchase', [BundleController::class, 'purchase'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*')->middleware('throttle:billing-checkout');
        Route::get('/me/bundles', [BundleController::class, 'mine']);

        Route::get('/me/avatar', [ProfileController::class, 'avatar'])->name('me.avatar');
        Route::get('/me', [ProfileController::class, 'show']);
        Route::patch('/me', [ProfileController::class, 'update'])->middleware('throttle:profile');
        Route::post('/me/onboarding', OnboardingController::class)->middleware('throttle:profile');
        Route::get('/me/plan', PlanController::class); // plan tier + monthly exam quotas (ADR-018); no onboarding needed
        Route::get('/me/subscription', [SubscriptionController::class, 'show']);
        Route::post('/me/subscription/cancel', [SubscriptionController::class, 'cancel'])->middleware('throttle:subscription-write');
        Route::get('/me/payment-transactions', [PaymentTransactionController::class, 'index']);
        Route::get('/me/refund-requests', [PaymentTransactionController::class, 'refunds']);
        Route::post('/me/payment-transactions/{id}/refund-requests', [PaymentTransactionController::class, 'requestRefund'])
            ->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:refund-request');
        Route::match(['put', 'patch'], '/me/password', [ProfileController::class, 'changePassword'])->middleware('throttle:password-change');
        Route::get('/me/sessions', [SessionController::class, 'index']);
        Route::delete('/me/sessions', [SessionController::class, 'destroyOthers']);
        Route::delete('/me/sessions/{id}', [SessionController::class, 'destroy'])->where('id', '[a-f0-9]{64}');
        Route::get('/me/social-accounts', [SocialAccountController::class, 'index']);
        Route::delete('/me/social-accounts/{provider}', [SocialAccountController::class, 'destroy'])
            ->where('provider', SocialProvider::routePattern())->middleware('throttle:profile');

        // Account overview needs a completed onboarding survey (customers only, ADR-014).
        Route::prefix('account')->middleware('onboarded')->group(function () {
            Route::get('/overview', [DashboardController::class, 'overview']);
        });

        // --- Student exams (Sprint 8): Skill Test, Part Test and Full Mock attempts, owner-scoped (404 for other users) ---
        Route::middleware('onboarded')->group(function () {
            $ulid = '[A-Za-z0-9]{26}';
            $slug = '[a-z0-9]+(?:-[a-z0-9]+)*';

            Route::get('/exams', [ExamCatalogController::class, 'index']);
            Route::get('/exams/{slug}', [ExamCatalogController::class, 'show'])->where('slug', $slug);
            Route::post('/exams/{slug}/attempts', [AttemptController::class, 'start'])->where('slug', $slug)->middleware('throttle:exam-start');

            Route::get('/attempts', [AttemptController::class, 'index']);
            Route::get('/progress/summary', [ProgressController::class, 'summary']); // ADR-018: no feature gate
            Route::post('/progress/heartbeat', [ProgressController::class, 'heartbeat'])->middleware('throttle:study-heartbeat');
            Route::get('/attempts/{id}', [AttemptController::class, 'show'])->where('id', $ulid);
            Route::post('/attempts/{id}/resume', [AttemptController::class, 'resume'])->where('id', $ulid);
            Route::put('/attempts/{id}/answers', [AttemptController::class, 'answers'])->where('id', $ulid)
                ->withoutMiddleware([ThrottleRequests::class.':api'])->middleware('throttle:exam-autosave');
            Route::post('/attempts/{id}/heartbeat', [AttemptController::class, 'heartbeat'])->where('id', $ulid)->middleware('throttle:exam-heartbeat');
            Route::post('/attempts/{id}/submit', [AttemptController::class, 'submit'])->where('id', $ulid)->middleware('throttle:exam-submit');
            Route::get('/attempts/{id}/result', [AttemptController::class, 'result'])->where('id', $ulid);
            Route::post('/attempts/{id}/media/{mediaId}/grant', [AttemptMediaController::class, 'grant'])
                ->where('id', $ulid)->where('mediaId', $ulid)->middleware('throttle:exam-media');

            // Sprint 11: Speaking recordings (chunked upload). Owner-only; segment PUTs have their own limiter.
            Route::get('/attempts/{id}/recordings', [RecordingController::class, 'index'])->where('id', $ulid);
            Route::post('/attempts/{id}/recordings', [RecordingController::class, 'store'])->where('id', $ulid)->middleware('throttle:speaking-write');
            Route::get('/recordings/{id}', [RecordingController::class, 'show'])->where('id', $ulid);
            Route::put('/recordings/{id}/segments/{seq}', [RecordingController::class, 'segment'])->where('id', $ulid)->where('seq', '[0-9]{1,4}')
                ->withoutMiddleware([ThrottleRequests::class.':api'])->middleware('throttle:speaking-upload');
            Route::post('/recordings/{id}/finalize', [RecordingController::class, 'finalize'])->where('id', $ulid)->middleware('throttle:speaking-write');
            Route::delete('/recordings/{id}', [RecordingController::class, 'destroy'])->where('id', $ulid)->middleware('throttle:speaking-write');
            Route::delete('/recordings/{id}/audio', [RecordingController::class, 'destroyAudio'])->where('id', $ulid)->middleware('throttle:speaking-write');
            Route::get('/recordings/{id}/playback', [RecordingController::class, 'playback'])->where('id', $ulid)->middleware('throttle:speaking-playback');

            // Sprint 10: Writing AI evaluation. Consent first; owner-only like every attempt route.
            Route::get('/ai-consent', [WritingEvaluationController::class, 'consent']);
            Route::post('/ai-consent', [WritingEvaluationController::class, 'agree'])->middleware('throttle:exam-submit');
            Route::get('/attempts/{id}/writing', [WritingEvaluationController::class, 'index'])->where('id', $ulid);
            Route::get('/attempts/{id}/writing/{questionId}', [WritingEvaluationController::class, 'show'])->where('id', $ulid)->where('questionId', $ulid);
            Route::post('/attempts/{id}/writing/{questionId}/evaluation', [WritingEvaluationController::class, 'store'])
                ->where('id', $ulid)->where('questionId', $ulid)->middleware('throttle:writing-ai');
            Route::post('/attempts/{id}/writing/{questionId}/evaluation/retry', [WritingEvaluationController::class, 'retry'])
                ->where('id', $ulid)->where('questionId', $ulid)->middleware('throttle:writing-ai');
        });

        // --- Vocabulary Track VT-1 (DRAFT): learner word bank, my words, decks, settings. Owner-scoped (404 for other users), onboarding required. ---
        Route::prefix('vocabulary')->middleware(['onboarded', 'cache.headers:no_store;private'])->group(function () {
            $ulid = '[A-Za-z0-9]{26}';
            $v = 'throttle:vocab-write';

            Route::get('/topics', [WordBankController::class, 'topics']);
            Route::get('/words', [WordBankController::class, 'index'])->defaults('resource', 'words');
            Route::get('/words/{publicId}', [WordBankController::class, 'show'])->where('publicId', $ulid);

            Route::get('/my-words', [MyWordController::class, 'index'])->defaults('resource', 'my_words');
            Route::post('/my-words', [MyWordController::class, 'store'])->middleware($v);
            Route::patch('/my-words/{id}', [MyWordController::class, 'update'])->where('id', $ulid)->middleware($v);
            Route::delete('/my-words/{id}', [MyWordController::class, 'destroy'])->where('id', $ulid)->middleware($v);

            Route::get('/decks', [VocabularyDeckController::class, 'index'])->defaults('resource', 'decks');
            Route::post('/decks', [VocabularyDeckController::class, 'store'])->middleware([$v, 'throttle:vocab-upload']);
            Route::get('/decks/{id}/cover', [VocabularyDeckController::class, 'cover'])->where('id', $ulid)->name('vocab.deck.cover')
                ->withoutMiddleware([SetCacheHeaders::class]);
            Route::get('/decks/{id}', [VocabularyDeckController::class, 'show'])->where('id', $ulid);
            Route::post('/decks/{id}/clone', [VocabularyDeckController::class, 'clone'])->where('id', $ulid)->middleware($v);
            Route::patch('/decks/{id}', [VocabularyDeckController::class, 'update'])->where('id', $ulid)->middleware([$v, 'throttle:vocab-upload']);
            Route::delete('/decks/{id}', [VocabularyDeckController::class, 'destroy'])->where('id', $ulid)->middleware($v);
            Route::put('/decks/{id}/words/{ref}', [VocabularyDeckController::class, 'addWord'])->where('id', $ulid)->where('ref', $ulid)->middleware($v);
            Route::delete('/decks/{id}/words/{ref}', [VocabularyDeckController::class, 'removeWord'])->where('id', $ulid)->where('ref', $ulid)->middleware($v);
            Route::post('/decks/{id}/practice-misses', [VocabularyDeckController::class, 'practiceMiss'])->where('id', $ulid)->middleware($v);
            Route::post('/practice-misses', [VocabularyDeckController::class, 'wordsMiss'])->middleware($v);

            // IELTS vocabulary roadmap (DRAFT): stages, and the finished practice sessions and quizzes of a system deck.
            Route::get('/roadmap', [DeckStepController::class, 'roadmap']);
            // Types > packs > journey (stations); the roadmap above stays as the IELTS adapter.
            Route::get('/groups', [VocabularyGroupController::class, 'index']);
            Route::get('/groups/{type}/packs', [VocabularyGroupController::class, 'packs'])->where('type', '[a-z0-9-]{1,40}');
            Route::get('/groups/{type}/packs/{pack}/journey', [VocabularyGroupController::class, 'journey'])->where('type', '[a-z0-9-]{1,40}')->where('pack', '[a-z0-9-]{1,60}');
            Route::post('/decks/{id}/steps', [DeckStepController::class, 'store'])->where('id', $ulid)->middleware($v);

            // VT-2: daily review. Reviews use their own, higher burst limit.
            Route::get('/review/queue', [VocabularyReviewController::class, 'queue']);
            Route::post('/reviews', [VocabularyReviewController::class, 'submit'])->middleware('throttle:vocab-review');
            Route::post('/practice-results', [VocabularyReviewController::class, 'practiceResults'])->middleware($v);
            Route::get('/progress', [VocabularyReviewController::class, 'progress']);

            // VT-3: games and gamification. Answers get their own limit (a fast round sends many), not the global limit.
            Route::get('/games', [GameController::class, 'index'])->defaults('resource', 'games');
            Route::get('/games/stats', [GameController::class, 'stats']);
            Route::post('/games', [GameController::class, 'store'])->middleware($v);
            Route::get('/games/{id}', [GameController::class, 'show'])->where('id', $ulid);
            Route::post('/games/{id}/answer', [GameController::class, 'answer'])->where('id', $ulid)
                ->withoutMiddleware([ThrottleRequests::class.':api'])->middleware('throttle:vocab-game');
            Route::post('/games/{id}/finish', [GameController::class, 'finish'])->where('id', $ulid)->middleware($v);
            Route::get('/gamification', [GameController::class, 'gamification']);

            // VT-4: Listening Spelling and Numbers Lab (DRAFT). Own limits: answers 90/min, create and finish 30/min.
            Route::get('/spelling/sessions', [SpellingController::class, 'index'])->defaults('resource', 'spell_sessions');
            Route::post('/spelling/sessions', [SpellingController::class, 'store'])->middleware('throttle:spell-write');
            Route::get('/spelling/sessions/{id}', [SpellingController::class, 'show'])->where('id', $ulid);
            Route::post('/spelling/sessions/{id}/answer', [SpellingController::class, 'answer'])->where('id', $ulid)
                ->withoutMiddleware([ThrottleRequests::class.':api'])->middleware('throttle:spell-answer');
            Route::post('/spelling/sessions/{id}/finish', [SpellingController::class, 'finish'])->where('id', $ulid)->middleware('throttle:spell-write');
            Route::get('/spelling/weak-spots', [SpellingController::class, 'weakSpots']);
            Route::get('/spelling/stats', [SpellingController::class, 'stats']);
            Route::get('/spelling/mistakes', [SpellingController::class, 'mistakes']);
            Route::post('/spelling/mistakes/sessions', [SpellingController::class, 'startMistakes'])->middleware('throttle:spell-write');
            Route::get('/spelling/recommendations', [SpellingController::class, 'recommendations']);

            // VT-5: badges and daily quests (GAM-24).
            Route::get('/achievements', [AchievementController::class, 'index']);

            Route::get('/settings', [VocabularySettingsController::class, 'show']);
            Route::put('/settings', [VocabularySettingsController::class, 'update'])->middleware($v);
        });

        // --- XP, levels, quests and badges (DRAFT): owner-scoped, onboarding required ---
        Route::middleware('onboarded')->group(function () {
            Route::get('/gamification', [GamificationController::class, 'show']);
            Route::get('/gamification/level', [GamificationController::class, 'level']);
            Route::put('/gamification/settings', [GamificationController::class, 'update'])->middleware('throttle:vocab-write');
        });

        // --- XP leaderboard (ADR-021): onboarding required; never returns names, emails or user ids ---
        Route::prefix('leaderboard')->middleware(['onboarded', 'cache.headers:no_store;private'])->group(function () {
            Route::get('/', [LeaderboardController::class, 'index']);
            Route::get('/last-week', [LeaderboardController::class, 'lastWeek']);
            Route::get('/avatar/{key}', [LeaderboardController::class, 'avatar'])->where('key', '[A-Za-z0-9]{26}')->name('leaderboard.avatar')
                ->withoutMiddleware([SetCacheHeaders::class, ThrottleRequests::class.':api'])->middleware('throttle:leaderboard-avatar');
        });

        // --- Schedule, notifications and courses (ADR-019, DRAFT): owner-scoped, onboarding required ---
        Route::middleware('onboarded')->group(function () {
            Route::get('/me/schedule', [ScheduleController::class, 'schedule']);
            Route::get('/me/notifications', [ScheduleController::class, 'notifications']);
            Route::post('/me/notifications/read', [ScheduleController::class, 'markRead'])->middleware('throttle:notification-read');
            Route::get('/me/study-sessions', [StudySessionController::class, 'index']);
            Route::post('/me/study-sessions', [StudySessionController::class, 'store'])->middleware('throttle:study-session-write');
            Route::patch('/me/study-sessions/{id}', [StudySessionController::class, 'update'])->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:study-session-write');
            Route::delete('/me/study-sessions/{id}', [StudySessionController::class, 'destroy'])->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:study-session-write');
            Route::get('/courses', [CourseController::class, 'index']);
            Route::post('/courses/{id}/enroll', [CourseController::class, 'enroll'])->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:course-enroll');
            Route::delete('/courses/{id}/enroll', [CourseController::class, 'leave'])->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:course-enroll');
        });

        // --- Admin (Sprint 5): EVERY route under /api/v1/admin lives in this one group
        // (auth:sanctum + account.active from the parent group, plus role:ADMIN). ---
        Route::prefix('admin')->middleware(['role:ADMIN'])->group(function () {
            $w = 'throttle:admin-write';
            $ulid = '[A-Za-z0-9]{26}';

            Route::get('/ping', AdminPingController::class);

            // Sprint 10: Writing evaluation (ADMIN only; no examiner role).
            Route::get('/writing/queue', [AdminWritingEvaluationController::class, 'queue']);
            Route::get('/writing/submissions/{publicId}', [AdminWritingEvaluationController::class, 'show'])->where('publicId', $ulid);
            Route::post('/writing/submissions/{publicId}/score', [AdminWritingEvaluationController::class, 'score'])->where('publicId', $ulid)->middleware('throttle:admin-write');
            // Sprint 11: Speaking evaluation (ADMIN only). Playback grants are audited (recording.accessed); purge as recording.purged.
            Route::get('/speaking/queue', [AdminSpeakingEvaluationController::class, 'queue'])->defaults('resource', 'speaking_queue');
            Route::get('/speaking/submissions/{publicId}', [AdminSpeakingEvaluationController::class, 'show'])->where('publicId', $ulid);
            Route::post('/speaking/submissions/{publicId}/score', [AdminSpeakingEvaluationController::class, 'score'])->where('publicId', $ulid)->middleware('throttle:admin-write');
            Route::get('/recordings/{id}/playback', [AdminSpeakingEvaluationController::class, 'playback'])->where('id', $ulid)->middleware('throttle:speaking-playback');
            Route::delete('/recordings/{id}', [AdminSpeakingEvaluationController::class, 'purge'])->where('id', $ulid)->middleware('throttle:admin-sensitive');
            // AI resources (provider, Gemini key, limits) editable by an admin instead of .env; the key is write-only.
            Route::get('/ai-settings', [AiSettingsController::class, 'show']);
            Route::put('/ai-settings', [AiSettingsController::class, 'update'])->middleware('throttle:admin-write');
            Route::post('/ai-settings/providers/{provider}/keys', [AiSettingsController::class, 'storeKey'])->middleware('throttle:admin-write');
            Route::delete('/ai-settings/providers/{provider}/keys/{id}', [AiSettingsController::class, 'destroyKey'])->middleware('throttle:admin-write');
            Route::post('/ai-settings/models', [AiSettingsController::class, 'models'])->middleware('throttle:admin-write');
            Route::post('/ai-settings/test', [AiSettingsController::class, 'test'])->middleware('throttle:admin-write');
            Route::get('/overview', AdminOverviewController::class);

            Route::get('/users', [AdminUserController::class, 'index'])->defaults('resource', 'users');
            Route::get('/users/{id}', [AdminUserController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::patch('/users/{id}/status', [AdminUserController::class, 'status'])->where('id', '[0-9]{1,18}')->defaults('change', 'status')->middleware($w);
            Route::patch('/users/{id}/role', [AdminUserController::class, 'role'])->where('id', '[0-9]{1,18}')->defaults('change', 'role')->middleware('throttle:admin-sensitive');

            // Static segments first: `logo` must never be captured by `{key}`.
            Route::post('/settings/logo', [AdminSettingsController::class, 'uploadLogo'])->middleware('throttle:admin-upload');
            Route::delete('/settings/logo', [AdminSettingsController::class, 'removeLogo'])->middleware($w);
            Route::get('/settings', [AdminSettingsController::class, 'index']);
            Route::patch('/settings', [AdminSettingsController::class, 'update'])->middleware($w);
            Route::get('/settings/{key}', [AdminSettingsController::class, 'show'])->where('key', '[a-z][a-z0-9_]{1,99}');
            Route::put('/settings/{key}', [AdminSettingsController::class, 'put'])->where('key', '[a-z][a-z0-9_]{1,99}')->middleware($w);
            Route::delete('/settings/{key}', [AdminSettingsController::class, 'reset'])->where('key', '[a-z][a-z0-9_]{1,99}')->middleware($w);

            Route::get('/faqs', [AdminFaqController::class, 'index'])->defaults('resource', 'faqs');
            Route::post('/faqs', [AdminFaqController::class, 'store'])->middleware($w);
            Route::post('/faqs/reorder', [AdminFaqController::class, 'reorder'])->defaults('faq_action', 'reorder')->middleware($w);
            Route::get('/faqs/{id}', [AdminFaqController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::match(['put', 'patch'], '/faqs/{id}', [AdminFaqController::class, 'update'])->where('id', '[0-9]{1,18}')->middleware($w);
            Route::delete('/faqs/{id}', [AdminFaqController::class, 'destroy'])->where('id', '[0-9]{1,18}')->middleware($w);

            Route::get('/contact-messages', [AdminContactMessageController::class, 'index'])->defaults('resource', 'contact');
            Route::get('/contact-messages/{id}', [AdminContactMessageController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::patch('/contact-messages/{id}', [AdminContactMessageController::class, 'update'])->where('id', '[0-9]{1,18}')->middleware($w);

            // Read-only on purpose: no write route exists for the audit trail.
            Route::get('/audit-logs', [AdminAuditLogController::class, 'index'])->defaults('resource', 'audit');
            Route::get('/audit-logs/{id}', [AdminAuditLogController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::get('/refund-requests', [AdminRefundRequestController::class, 'index']);
            Route::post('/refund-requests', [AdminRefundRequestController::class, 'store'])->middleware('throttle:admin-sensitive');
            Route::post('/refund-requests/{id}/approve', [AdminRefundRequestController::class, 'approve'])
                ->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:admin-sensitive');
            Route::post('/refund-requests/{id}/reject', [AdminRefundRequestController::class, 'reject'])
                ->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:admin-sensitive');
            Route::post('/refund-requests/{id}/complete', [AdminRefundRequestController::class, 'complete'])
                ->where('id', '[A-Za-z0-9]{26}')->middleware('throttle:admin-sensitive');

            // --- Sprint 7: central question bank and exam management (admin only, no student endpoints) ---
            $ver = '[0-9]{1,5}';

            // Reading/Listening fast import: convert is pure (no DB write); commit is one transaction.
            Route::post('/exam-imports/convert', [AdminExamImportController::class, 'convert'])->middleware('throttle:admin-exam-check');
            Route::post('/exam-imports', [AdminExamImportController::class, 'store'])->middleware($w);

            Route::get('/media', [AdminMediaController::class, 'index'])->defaults('resource', 'media');
            Route::post('/media', [AdminMediaController::class, 'store'])->middleware('throttle:admin-upload');
            Route::get('/media/{publicId}', [AdminMediaController::class, 'show'])->where('publicId', $ulid);
            Route::get('/media/{publicId}/file', [AdminMediaController::class, 'file'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/media/{publicId}', [AdminMediaController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/media/{publicId}', [AdminMediaController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);

            Route::get('/passages', [AdminPassageController::class, 'index'])->defaults('resource', 'passages');
            Route::post('/passages', [AdminPassageController::class, 'store'])->middleware($w);
            Route::get('/passages/{publicId}', [AdminPassageController::class, 'show'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/passages/{publicId}', [AdminPassageController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/passages/{publicId}', [AdminPassageController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);
            Route::post('/passages/{publicId}/archive', [AdminPassageController::class, 'archive'])->where('publicId', $ulid)->middleware($w);
            Route::post('/passages/{publicId}/restore', [AdminPassageController::class, 'restore'])->where('publicId', $ulid)->middleware($w);

            Route::get('/question-groups', [AdminQuestionGroupController::class, 'index'])->defaults('resource', 'question_groups');
            Route::post('/question-groups', [AdminQuestionGroupController::class, 'store'])->middleware($w);
            Route::get('/question-groups/{publicId}', [AdminQuestionGroupController::class, 'show'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/question-groups/{publicId}', [AdminQuestionGroupController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/question-groups/{publicId}', [AdminQuestionGroupController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);
            Route::post('/question-groups/{publicId}/archive', [AdminQuestionGroupController::class, 'archive'])->where('publicId', $ulid)->middleware($w);
            Route::post('/question-groups/{publicId}/restore', [AdminQuestionGroupController::class, 'restore'])->where('publicId', $ulid)->middleware($w);

            // --- Exam bundles (ADR-023) ---
            Route::get('/exam-bundles', [AdminExamBundleController::class, 'index'])->defaults('resource', 'exam_bundles');
            Route::post('/exam-bundles', [AdminExamBundleController::class, 'store'])->middleware($w);
            Route::get('/exam-bundles/{publicId}', [AdminExamBundleController::class, 'show'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/exam-bundles/{publicId}', [AdminExamBundleController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-bundles/{publicId}/publish', [AdminExamBundleController::class, 'publish'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-bundles/{publicId}/archive', [AdminExamBundleController::class, 'archive'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-bundles/{publicId}/thumbnail', [AdminExamBundleController::class, 'uploadThumbnail'])->where('publicId', $ulid)->middleware('throttle:admin-upload');
            Route::delete('/exam-bundles/{publicId}/thumbnail', [AdminExamBundleController::class, 'removeThumbnail'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-bundles/{publicId}/items', [AdminExamBundleController::class, 'addItems'])->where('publicId', $ulid)->middleware($w);
            Route::put('/exam-bundles/{publicId}/items/order', [AdminExamBundleController::class, 'reorderItems'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/exam-bundles/{publicId}/items/{setId}', [AdminExamBundleController::class, 'removeItem'])->where('publicId', $ulid)->where('setId', $ulid)->middleware($w);
            Route::get('/exam-bundles/{publicId}/grants', [AdminExamBundleGrantController::class, 'index'])->where('publicId', $ulid)->defaults('resource', 'exam_bundle_grants');
            Route::post('/exam-bundles/{publicId}/grants', [AdminExamBundleGrantController::class, 'store'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-bundle-grants/{id}/revoke', [AdminExamBundleGrantController::class, 'revoke'])->where('id', '[0-9]{1,18}')->middleware($w);

            Route::get('/exam-sets', [AdminExamSetController::class, 'index'])->defaults('resource', 'exam_sets');
            Route::post('/exam-sets', [AdminExamSetController::class, 'store'])->middleware($w);
            Route::get('/exam-parts', [AdminExamPartController::class, 'index'])->defaults('resource', 'exam_parts');
            Route::post('/exam-sets/compose', [AdminExamSetController::class, 'compose'])->middleware($w);
            Route::get('/exam-sets/{publicId}', [AdminExamSetController::class, 'show'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/exam-sets/{publicId}', [AdminExamSetController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/exam-sets/{publicId}', [AdminExamSetController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-sets/{publicId}/archive', [AdminExamSetController::class, 'archive'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-sets/{publicId}/restore', [AdminExamSetController::class, 'restore'])->where('publicId', $ulid)->middleware($w);
            Route::post('/exam-sets/{publicId}/thumbnail', [AdminExamSetController::class, 'uploadThumbnail'])->where('publicId', $ulid)->middleware('throttle:admin-upload');
            Route::delete('/exam-sets/{publicId}/thumbnail', [AdminExamSetController::class, 'removeThumbnail'])->where('publicId', $ulid)->middleware($w);

            Route::post('/exam-sets/{publicId}/versions', [AdminExamVersionController::class, 'store'])->where('publicId', $ulid)->middleware($w);
            Route::get('/exam-sets/{publicId}/versions/{version}', [AdminExamVersionController::class, 'show'])->where('publicId', $ulid)->where('version', $ver);
            Route::match(['put', 'patch'], '/exam-sets/{publicId}/versions/{version}', [AdminExamVersionController::class, 'update'])->where('publicId', $ulid)->where('version', $ver)->middleware($w);
            Route::delete('/exam-sets/{publicId}/versions/{version}', [AdminExamVersionController::class, 'destroy'])->where('publicId', $ulid)->where('version', $ver)->middleware($w);
            Route::get('/exam-sets/{publicId}/versions/{version}/validate', [AdminExamVersionController::class, 'validateVersion'])->where('publicId', $ulid)->where('version', $ver)->middleware('throttle:admin-exam-check');
            Route::post('/exam-sets/{publicId}/versions/{version}/publish', [AdminExamVersionController::class, 'publish'])->where('publicId', $ulid)->where('version', $ver)->middleware('throttle:admin-publish');
            Route::post('/exam-sets/{publicId}/versions/{version}/archive', [AdminExamVersionController::class, 'archive'])->where('publicId', $ulid)->where('version', $ver)->middleware($w);
            // Sprint 8: read-only attempts of an exam set ("in use").
            Route::get('/exam-sets/{publicId}/attempts', [AdminExamAttemptController::class, 'index'])->where('publicId', $ulid)->defaults('resource', 'exam_attempts');
            // ADR-019 (DRAFT): schedule, events and courses.
            Route::put('/exam-sets/{publicId}/schedule', [AdminExamSetController::class, 'schedule'])->where('publicId', $ulid)->middleware($w);
            Route::get('/schedule', [AdminScheduleController::class, 'index'])->defaults('resource', 'schedule');

            Route::get('/events', [AdminEventController::class, 'index'])->defaults('resource', 'events');
            Route::post('/events', [AdminEventController::class, 'store'])->middleware($w);
            Route::get('/events/{publicId}', [AdminEventController::class, 'show'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/events/{publicId}', [AdminEventController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/events/{publicId}', [AdminEventController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);

            Route::get('/courses', [AdminCourseController::class, 'index'])->defaults('resource', 'courses');
            Route::post('/courses', [AdminCourseController::class, 'store'])->middleware($w);
            Route::get('/courses/{publicId}', [AdminCourseController::class, 'show'])->where('publicId', $ulid);
            Route::match(['put', 'patch'], '/courses/{publicId}', [AdminCourseController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/courses/{publicId}', [AdminCourseController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);

            Route::get('/exam-sets/{publicId}/versions/{version}/preview', [AdminExamVersionController::class, 'preview'])->where('publicId', $ulid)->where('version', $ver)->middleware('throttle:admin-exam-check');

            // --- IELTS vocabulary: admins add topics and edit the words of each topic (one by one or as JSON) ---
            $topic = '[a-z0-9-]{1,60}';
            Route::get('/vocabulary/topics', [AdminVocabularyTopicController::class, 'index']);
            Route::post('/vocabulary/topics', [AdminVocabularyTopicController::class, 'store'])->middleware($w);
            Route::get('/vocabulary/topics/{slug}', [AdminVocabularyTopicController::class, 'show'])->where('slug', $topic);
            Route::put('/vocabulary/topics/{slug}', [AdminVocabularyTopicController::class, 'replace'])->where('slug', $topic)->middleware($w);
            Route::patch('/vocabulary/topics/{slug}', [AdminVocabularyTopicController::class, 'update'])->where('slug', $topic)->middleware($w);
            Route::delete('/vocabulary/topics/{slug}', [AdminVocabularyTopicController::class, 'destroy'])->where('slug', $topic)->middleware($w);
            Route::post('/vocabulary/topics/{slug}/words', [AdminVocabularyWordController::class, 'store'])->where('slug', $topic)->middleware($w);
            Route::post('/vocabulary/topics/{slug}/words/bulk', [AdminVocabularyWordController::class, 'storeMany'])->where('slug', $topic)->middleware($w);
            // AI drafts (nothing is saved); each call is one AI request.
            Route::post('/vocabulary/ai/topics/draft', [AdminVocabularyAiController::class, 'topics'])->middleware('throttle:admin-ai-draft');
            Route::post('/vocabulary/ai/words/draft', [AdminVocabularyAiController::class, 'words'])->middleware('throttle:admin-ai-draft');
            Route::put('/vocabulary/words/{publicId}', [AdminVocabularyWordController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/vocabulary/words/{publicId}', [AdminVocabularyWordController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);

            // Vocabulary types > packs > stations (topics of a pack) > words (DRAFT, ADR pending): see docs/architecture/VOCABULARY_GROUPS_AND_PACKS.md
            $type = '[a-z0-9-]{1,40}';
            Route::get('/vocabulary/groups', [AdminVocabularyPackController::class, 'groups']);
            Route::post('/vocabulary/groups', [AdminVocabularyPackController::class, 'storeGroup'])->middleware($w);
            Route::patch('/vocabulary/groups/{slug}', [AdminVocabularyPackController::class, 'updateGroup'])->where('slug', $type)->middleware($w);
            Route::get('/vocabulary/groups/{slug}/packs', [AdminVocabularyPackController::class, 'index'])->where('slug', $type);
            Route::post('/vocabulary/groups/{slug}/packs', [AdminVocabularyPackController::class, 'store'])->where('slug', $type)->middleware($w);
            Route::put('/vocabulary/groups/{slug}/packs/order', [AdminVocabularyPackController::class, 'order'])->where('slug', $type)->middleware($w);
            Route::get('/vocabulary/packs/{publicId}', [AdminVocabularyPackController::class, 'show'])->where('publicId', $ulid);
            Route::patch('/vocabulary/packs/{publicId}', [AdminVocabularyPackController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/vocabulary/packs/{publicId}', [AdminVocabularyPackController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);
            Route::post('/vocabulary/packs/{publicId}/distribute', [AdminVocabularyPackController::class, 'distribute'])->where('publicId', $ulid)->middleware($w);
            Route::post('/vocabulary/packs/{publicId}/words/bulk', [AdminVocabularyPackController::class, 'storeWords'])->where('publicId', $ulid)->middleware($w);
            Route::post('/vocabulary/packs/{publicId}/stations', [AdminVocabularyStationController::class, 'store'])->where('publicId', $ulid)->middleware($w);
            Route::put('/vocabulary/packs/{publicId}/stations/order', [AdminVocabularyStationController::class, 'order'])->where('publicId', $ulid)->middleware($w);
            Route::patch('/vocabulary/stations/{publicId}', [AdminVocabularyStationController::class, 'update'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/vocabulary/stations/{publicId}', [AdminVocabularyStationController::class, 'destroy'])->where('publicId', $ulid)->middleware($w);
            Route::post('/vocabulary/stations/{publicId}/words', [AdminVocabularyStationController::class, 'addWord'])->where('publicId', $ulid)->middleware($w);
            Route::post('/vocabulary/stations/{publicId}/words/bulk', [AdminVocabularyStationController::class, 'addWords'])->where('publicId', $ulid)->middleware($w);
            Route::put('/vocabulary/stations/{publicId}/words/order', [AdminVocabularyStationController::class, 'orderWords'])->where('publicId', $ulid)->middleware($w);
            Route::delete('/vocabulary/stations/{publicId}/words/{wordId}', [AdminVocabularyStationController::class, 'removeWord'])->where('publicId', $ulid)->where('wordId', $ulid)->middleware($w);
            Route::post('/vocabulary/stations/{publicId}/words/{wordId}/move', [AdminVocabularyStationController::class, 'moveWord'])->where('publicId', $ulid)->where('wordId', $ulid)->middleware($w);
            Route::get('/vocabulary/words', [AdminVocabularyWordController::class, 'bank']);

            // VT-4: Spelling Lab pools (DRAFT); entries are disabled, not deleted.
            Route::get('/vocabulary/spell-pool', [AdminVocabularySpellPoolController::class, 'index'])->defaults('resource', 'spell_pool');
            Route::post('/vocabulary/spell-pool', [AdminVocabularySpellPoolController::class, 'store'])->middleware($w);
            Route::match(['put', 'patch'], '/vocabulary/spell-pool/{publicId}', [AdminVocabularySpellPoolController::class, 'update'])->where('publicId', $ulid)->middleware($w);
        });
    });
});
