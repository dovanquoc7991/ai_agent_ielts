<?php

use App\Enums\SocialProvider;
use App\Http\Controllers\Api\V1\Account\DashboardController;
use App\Http\Controllers\Api\V1\Account\OnboardingController;
use App\Http\Controllers\Api\V1\Account\OrderController as AccountOrderController;
use App\Http\Controllers\Api\V1\Account\ProfileController;
use App\Http\Controllers\Api\V1\Account\SessionController;
use App\Http\Controllers\Api\V1\Account\SocialAccountController;
use App\Http\Controllers\Api\V1\Admin\AuditLogController as AdminAuditLogController;
use App\Http\Controllers\Api\V1\Admin\ContactMessageController as AdminContactMessageController;
use App\Http\Controllers\Api\V1\Admin\CouponController as AdminCouponController;
use App\Http\Controllers\Api\V1\Admin\FaqController as AdminFaqController;
use App\Http\Controllers\Api\V1\Admin\OrderController as AdminOrderController;
use App\Http\Controllers\Api\V1\Admin\OverviewController as AdminOverviewController;
use App\Http\Controllers\Api\V1\Admin\PackageController as AdminPackageController;
use App\Http\Controllers\Api\V1\Admin\PaymentConfirmationController;
use App\Http\Controllers\Api\V1\Admin\PaymentController as AdminPaymentController;
use App\Http\Controllers\Api\V1\Admin\SettingsController as AdminSettingsController;
use App\Http\Controllers\Api\V1\Admin\UserController as AdminUserController;
use App\Http\Controllers\Api\V1\Admin\PingController as AdminPingController;
use App\Http\Controllers\Api\V1\Auth\CurrentSessionController;
use App\Http\Controllers\Api\V1\Auth\EmailVerificationController;
use App\Http\Controllers\Api\V1\Auth\LoginController;
use App\Http\Controllers\Api\V1\Auth\LogoutController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\Auth\RegisterController;
use App\Http\Controllers\Api\V1\Auth\SocialAuthController;
use App\Http\Controllers\Api\V1\Commerce\CartController;
use App\Http\Controllers\Api\V1\Commerce\CheckoutController;
use App\Http\Controllers\Api\V1\Commerce\TestPaymentController;
use App\Http\Controllers\Api\V1\Public\ContactController;
use App\Http\Controllers\Api\V1\Public\FaqController;
use App\Http\Controllers\Api\V1\Public\PackageController;
use App\Http\Controllers\Api\V1\Public\PaymentMethodController;
use App\Http\Controllers\Api\V1\Public\SettingsController;
use App\Http\Controllers\Api\V1\Public\SitemapController;
use App\Http\Controllers\Api\V1\Webhooks\PaymentWebhookController;
use App\Http\Controllers\HealthController;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

// Unversioned liveness probe: no DB, no session, no throttle.
Route::get('/health', HealthController::class)
    ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class, ThrottleRequests::class.':api']);

Route::prefix('v1')->group(function () {
    Route::get('/packages', [PackageController::class, 'index']);
    Route::get('/packages/{slug}', [PackageController::class, 'show'])
        ->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    Route::get('/settings/public', SettingsController::class);
    Route::get('/faqs', FaqController::class);
    Route::get('/sitemap-data', [SitemapController::class, 'data']);
    Route::post('/contact', [ContactController::class, 'store'])->middleware('throttle:contact');

    // Enabled payment providers only (the test provider is never listed in production).
    Route::get('/payment-methods', PaymentMethodController::class);

    // Server-to-server payment callbacks: HMAC signature instead of session/CSRF/user; disabled without a secret.
    Route::post('/webhooks/payments/{provider}', PaymentWebhookController::class)
        ->where('provider', '[a-z0-9_-]{1,32}')
        ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class, ThrottleRequests::class.':api'])
        ->middleware('throttle:webhooks');

    // --- Auth (Sanctum SPA cookie mode; CSRF enforced for stateful origins) ---
    Route::prefix('auth')->group(function () {
        Route::post('/register', RegisterController::class)->middleware('throttle:register');
        Route::post('/login', LoginController::class)->middleware('throttle.login');
        // Public session probe: always 200 `{data: User|null}`; own 120/min limiter instead of the global 60/min.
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

    // --- Authenticated customer area ---
    Route::middleware(['auth:sanctum', 'account.active'])->group(function () {
        Route::get('/me/avatar', [ProfileController::class, 'avatar'])->name('me.avatar');
        Route::get('/me', [ProfileController::class, 'show']);
        Route::patch('/me', [ProfileController::class, 'update'])->middleware('throttle:profile');
        Route::post('/me/onboarding', OnboardingController::class)->middleware('throttle:profile');
        Route::match(['put', 'patch'], '/me/password', [ProfileController::class, 'changePassword'])->middleware('throttle:password-change');
        Route::get('/me/sessions', [SessionController::class, 'index']);
        Route::delete('/me/sessions', [SessionController::class, 'destroyOthers']);
        Route::delete('/me/sessions/{id}', [SessionController::class, 'destroy'])->where('id', '[a-f0-9]{64}');
        Route::get('/me/social-accounts', [SocialAccountController::class, 'index']);
        Route::delete('/me/social-accounts/{provider}', [SocialAccountController::class, 'destroy'])
            ->where('provider', SocialProvider::routePattern())->middleware('throttle:profile');

        // account/*, cart and checkout need a completed onboarding survey (customers only, ADR-014).
        Route::prefix('account')->middleware('onboarded')->group(function () {
            Route::get('/overview', [DashboardController::class, 'overview']);
            Route::get('/packages', [DashboardController::class, 'packages']);
            Route::get('/orders', [DashboardController::class, 'orders']);
            Route::get('/orders/{publicId}', [DashboardController::class, 'order'])->where('publicId', '[A-Za-z0-9]{26}');
            Route::get('/payments', [DashboardController::class, 'payments']);
            Route::post('/orders/{publicId}/cancel', [AccountOrderController::class, 'cancel'])
                ->where('publicId', '[A-Za-z0-9]{26}')->middleware('throttle:order-cancel');
        });

        // Server-side cart (owner-scoped; the client only sends package ids, quantities and a coupon code).
        Route::prefix('cart')->middleware('onboarded')->group(function () {
            Route::get('/', [CartController::class, 'show']);
            Route::delete('/', [CartController::class, 'clear'])->middleware('throttle:cart-write');
            Route::post('/items', [CartController::class, 'addItem'])->middleware('throttle:cart-write');
            Route::patch('/items/{item}', [CartController::class, 'updateItem'])->where('item', '[0-9]{1,18}')->middleware('throttle:cart-write');
            Route::delete('/items/{item}', [CartController::class, 'removeItem'])->where('item', '[0-9]{1,18}')->middleware('throttle:cart-write');
            Route::post('/merge', [CartController::class, 'merge'])->middleware('throttle:cart-write');
            Route::post('/coupon', [CartController::class, 'applyCoupon'])->middleware('throttle:coupon');
            Route::delete('/coupon', [CartController::class, 'removeCoupon'])->middleware('throttle:cart-write');
        });

        // Checkout: verified email (setting-driven), throttled, optional Idempotency-Key header.
        Route::post('/checkout', CheckoutController::class)->middleware(['onboarded', 'ensure.verified', 'throttle:checkout']);

        // Test provider simulation: 404 unless the test provider is enabled (never in production).
        Route::post('/payments/{publicId}/test-complete', [TestPaymentController::class, 'complete'])
            ->where('publicId', '[A-Za-z0-9]{26}')->middleware(['onboarded', 'throttle:test-payment']);

        // --- Admin (Sprint 5): EVERY route under /api/v1/admin lives in this one group
        // (auth:sanctum + account.active from the parent group, plus role:ADMIN). ---
        Route::prefix('admin')->middleware(['role:ADMIN'])->group(function () {
            $w = 'throttle:admin-write';
            $ulid = '[A-Za-z0-9]{26}';

            Route::get('/ping', AdminPingController::class);
            Route::get('/overview', AdminOverviewController::class);

            Route::get('/packages', [AdminPackageController::class, 'index'])->defaults('resource', 'packages');
            Route::post('/packages', [AdminPackageController::class, 'store'])->middleware($w);
            Route::get('/packages/{id}', [AdminPackageController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::match(['put', 'patch'], '/packages/{id}', [AdminPackageController::class, 'update'])->where('id', '[0-9]{1,18}')->middleware($w);
            Route::delete('/packages/{id}', [AdminPackageController::class, 'archive'])->where('id', '[0-9]{1,18}')->middleware($w);
            Route::post('/packages/{id}/restore', [AdminPackageController::class, 'restore'])->where('id', '[0-9]{1,18}')->middleware($w);

            Route::get('/users', [AdminUserController::class, 'index'])->defaults('resource', 'users');
            Route::get('/users/{id}', [AdminUserController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::patch('/users/{id}/status', [AdminUserController::class, 'status'])->where('id', '[0-9]{1,18}')->defaults('change', 'status')->middleware($w);
            Route::patch('/users/{id}/role', [AdminUserController::class, 'role'])->where('id', '[0-9]{1,18}')->defaults('change', 'role')->middleware('throttle:admin-sensitive');

            Route::get('/orders', [AdminOrderController::class, 'index'])->defaults('resource', 'orders');
            Route::get('/orders/{publicId}', [AdminOrderController::class, 'show'])->where('publicId', $ulid);
            Route::post('/orders/{publicId}/cancel', [AdminOrderController::class, 'cancel'])->where('publicId', $ulid)->defaults('action', 'cancel')->middleware($w);
            Route::post('/orders/{publicId}/refund', [AdminOrderController::class, 'refund'])->where('publicId', $ulid)->defaults('action', 'refund')->middleware('throttle:admin-sensitive');

            Route::get('/payments', [AdminPaymentController::class, 'index'])->defaults('resource', 'payments');
            Route::get('/payments/{publicId}', [AdminPaymentController::class, 'show'])->where('publicId', $ulid);
            Route::post('/payments/{publicId}/confirm', [PaymentConfirmationController::class, 'confirm'])->where('publicId', $ulid)->middleware('throttle:admin-confirm');
            Route::post('/payments/{publicId}/fail', [AdminPaymentController::class, 'fail'])->where('publicId', $ulid)->defaults('action', 'fail')->middleware($w);

            Route::get('/coupons', [AdminCouponController::class, 'index'])->defaults('resource', 'coupons');
            Route::post('/coupons', [AdminCouponController::class, 'store'])->middleware($w);
            Route::get('/coupons/{id}', [AdminCouponController::class, 'show'])->where('id', '[0-9]{1,18}');
            Route::match(['put', 'patch'], '/coupons/{id}', [AdminCouponController::class, 'update'])->where('id', '[0-9]{1,18}')->middleware($w);
            Route::delete('/coupons/{id}', [AdminCouponController::class, 'destroy'])->where('id', '[0-9]{1,18}')->middleware($w);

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
        });
    });
});
