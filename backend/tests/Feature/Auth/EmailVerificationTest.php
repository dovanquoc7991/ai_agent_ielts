<?php

namespace Tests\Feature\Auth;

use App\Models\WebsiteSetting;
use App\Notifications\ResetPasswordNotification;
use App\Notifications\VerifyEmailNotification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Route;

class EmailVerificationTest extends AuthTestCase
{
    /** Returns the API path (with query) that the SPA page forwards, extracted from the mail link. */
    private function apiPathFromMail($user): string
    {
        $url = (new VerifyEmailNotification)->toMail($user)->actionUrl;
        $this->assertStringStartsWith(config('site.frontend_url').'/verify-email?', $url);
        parse_str(parse_url($url, PHP_URL_QUERY), $q);

        return "/api/v1/auth/email/verify/{$q['id']}/{$q['hash']}?expires={$q['expires']}&signature={$q['signature']}";
    }

    public function test_valid_link_verifies_email_without_session(): void
    {
        $user = $this->customer(['email_verified_at' => null]);

        $this->postJson($this->apiPathFromMail($user))->assertOk()->assertJsonPath('data.email_verified', true);
        $this->assertTrue($user->fresh()->hasVerifiedEmail());

        // Idempotent.
        $this->postJson($this->apiPathFromMail($user))->assertOk();
    }

    public function test_expired_link_is_rejected(): void
    {
        $user = $this->customer(['email_verified_at' => null]);
        $path = $this->apiPathFromMail($user);
        $this->travel(61)->minutes();

        $this->assertEnvelope($this->postJson($path), 403, 'forbidden');
        $this->assertFalse($user->fresh()->hasVerifiedEmail());
    }

    public function test_tampered_links_are_rejected(): void
    {
        $user = $this->customer(['email_verified_at' => null]);
        $victim = $this->customer(['email_verified_at' => null]);
        $path = $this->apiPathFromMail($user);

        // Tampered signature.
        $this->postJson(preg_replace('/signature=([a-f0-9])/', 'signature=0$1', $path))->assertStatus(403);
        // Tampered expiry.
        $this->postJson(preg_replace('/expires=\d+/', 'expires='.(time() + 999999), $path))->assertStatus(403);
        // Signature reused on another user's id.
        $this->postJson(str_replace("/verify/{$user->id}/", "/verify/{$victim->id}/", $path))->assertStatus(403);
        // Unsigned.
        $this->postJson("/api/v1/auth/email/verify/{$user->id}/".sha1($user->email))->assertStatus(403);

        $this->assertFalse($user->fresh()->hasVerifiedEmail());
        $this->assertFalse($victim->fresh()->hasVerifiedEmail());
    }

    public function test_link_for_old_email_is_dead_after_email_change(): void
    {
        $user = $this->customer(['email_verified_at' => null]);
        $path = $this->apiPathFromMail($user);
        $user->forceFill(['email' => 'new@example.test'])->save();

        $this->postJson($path)->assertStatus(403);
        $this->assertFalse($user->fresh()->hasVerifiedEmail());
    }

    public function test_resend_requires_auth_is_generic_and_throttled(): void
    {
        $this->postJson('/api/v1/auth/email/resend')->assertStatus(401);

        Notification::fake();
        $user = $this->customer(['email_verified_at' => null]);
        $this->actingAs($user);
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/v1/auth/email/resend')->assertStatus(202);
        }
        Notification::assertSentToTimes($user, VerifyEmailNotification::class, 3);

        $r = $this->postJson('/api/v1/auth/email/resend');
        $this->assertEnvelope($r, 429, 'rate_limited');
    }

    public function test_resend_for_verified_user_sends_nothing_but_same_response(): void
    {
        Notification::fake();
        $user = $this->customer();
        $this->actingAs($user)->postJson('/api/v1/auth/email/resend')->assertStatus(202);
        Notification::assertNothingSent();
    }

    public function test_verification_notification_is_queued(): void
    {
        $this->assertInstanceOf(ShouldQueue::class, new VerifyEmailNotification);
        $this->assertInstanceOf(ShouldQueue::class, new ResetPasswordNotification('t'));
    }

    public function test_ensure_verified_middleware(): void
    {
        Route::middleware(['api', 'auth:sanctum', 'ensure.verified'])->get('/api/v1/_probe/verified', fn () => ['ok' => true]);

        $this->postJson('/api/v1/auth/logout');
        $this->getJson('/api/v1/_probe/verified')->assertStatus(401);

        $unverified = $this->customer(['email_verified_at' => null]);
        $this->assertEnvelope($this->actingAs($unverified)->getJson('/api/v1/_probe/verified'), 403, 'forbidden');

        $this->actingAs($this->customer())->getJson('/api/v1/_probe/verified')->assertOk();
    }

    public function test_ensure_verified_respects_admin_toggle(): void
    {
        Route::middleware(['api', 'auth:sanctum', 'ensure.verified'])->get('/api/v1/_probe/verified2', fn () => ['ok' => true]);
        WebsiteSetting::query()->updateOrCreate(
            ['key' => 'email_verification_required_for_checkout'],
            ['value' => false, 'is_public' => true, 'group' => 'commerce'],
        );
        Cache::flush();

        $this->actingAs($this->customer(['email_verified_at' => null]))->getJson('/api/v1/_probe/verified2')->assertOk();
    }
}
