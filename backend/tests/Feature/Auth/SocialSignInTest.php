<?php

namespace Tests\Feature\Auth;

use App\Enums\Role;
use App\Models\AuditLog;
use App\Models\SocialAccount;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Auth\SocialSignInService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\FacebookProvider;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\User as SocialiteUser;
use Mockery;
use PHPUnit\Framework\Attributes\DataProvider;

/** ADR-012: Google / Facebook sign-in, account resolution and linked-account settings. */
class SocialSignInTest extends AuthTestCase
{
    private const FRONTEND = 'http://localhost:5173';

    /** @var array<string, Mockery\MockInterface> faked Socialite drivers by provider */
    private array $drivers = [];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'site.frontend_url' => self::FRONTEND,
            'services.google.client_id' => 'google-id', 'services.google.client_secret' => 'google-secret',
            'services.facebook.client_id' => 'facebook-id', 'services.facebook.client_secret' => 'facebook-secret',
        ]);
        Notification::fake();
    }

    private function identity(string $id, ?string $email, ?string $name = 'Ann Lee', array $raw = []): SocialiteUser
    {
        return (new SocialiteUser)->setRaw($raw + ['email' => $email])->map(['id' => $id, 'email' => $email, 'name' => $name]);
    }

    private function fakeProvider(string $provider, SocialiteUser $user): void
    {
        $driver = Mockery::mock($provider === 'google' ? GoogleProvider::class : FacebookProvider::class);
        $driver->shouldReceive('user')->andReturn($user);
        $driver->shouldReceive('setScopes')->andReturnSelf();
        $driver->shouldReceive('with')->andReturnSelf();
        $driver->shouldReceive('redirectUrl')->andReturnSelf();
        $driver->shouldReceive('redirect')->andReturn(new RedirectResponse('https://provider.example/authorize'));
        // Later calls replace the driver, so a test can sign in twice with different identities.
        $first = $this->drivers === [];
        $this->drivers[$provider] = $driver;
        if ($first) {
            Socialite::shouldReceive('driver')->andReturnUsing(fn (string $name) => $this->drivers[$name]);
        }
    }

    private function google(string $id, ?string $email, bool $verified = true): void
    {
        $this->fakeProvider('google', $this->identity($id, $email, 'Ann Lee', ['email_verified' => $verified]));
    }

    private function hitCallback(string $provider = 'google', array $query = ['code' => 'c', 'state' => 's'])
    {
        return $this->get("/api/v1/auth/$provider/callback?".http_build_query($query));
    }

    private function assertSocialError($response, string $code): void
    {
        $response->assertRedirect(self::FRONTEND.'/login?social_error='.$code);
        $this->assertGuest('web');
    }

    // --- Redirect -----------------------------------------------------------------------------------------------

    public function test_redirect_sends_the_browser_to_the_provider_with_state(): void
    {
        $response = $this->get('/api/v1/auth/google/redirect');

        $response->assertStatus(302);
        $location = $response->headers->get('Location');
        $this->assertStringStartsWith('https://accounts.google.com/', $location);
        $this->assertStringContainsString('state='.session('state'), $location);
        $this->assertStringContainsString(urlencode('/api/v1/auth/google/callback'), $location);
        parse_str((string) parse_url($location, PHP_URL_QUERY), $q);
        $this->assertSame('select_account', $q['prompt']);
    }

    public function test_redirect_uri_is_absolute_from_app_url_not_the_request_host(): void
    {
        config(['app.url' => 'https://api.example.test/']);

        $location = $this->get('http://evil.example/api/v1/auth/google/redirect')->assertStatus(302)->headers->get('Location');

        parse_str((string) parse_url($location, PHP_URL_QUERY), $q);
        $this->assertSame('https://api.example.test/api/v1/auth/google/callback', $q['redirect_uri']);
    }

    public function test_facebook_redirect_requests_only_the_email_scope(): void
    {
        $location = $this->get('/api/v1/auth/facebook/redirect')->assertStatus(302)->headers->get('Location');

        $this->assertStringStartsWith('https://www.facebook.com/', $location);
        parse_str((string) parse_url($location, PHP_URL_QUERY), $q);
        $this->assertSame('email', $q['scope']);
    }

    public function test_unknown_provider_is_404(): void
    {
        $this->get('/api/v1/auth/twitter/redirect')->assertNotFound();
        $this->get('/api/v1/auth/twitter/callback')->assertNotFound();
        $this->get('/api/v1/auth/Google/redirect')->assertNotFound();
    }

    public function test_unconfigured_provider_redirects_with_unavailable(): void
    {
        config(['services.facebook.client_secret' => '']);

        $this->assertSocialError($this->get('/api/v1/auth/facebook/redirect'), 'unavailable');
        $this->assertSocialError($this->hitCallback('facebook'), 'unavailable');
    }

    // --- Account resolution ----------------------------------------------------------------------------------------

    public function test_a_new_social_user_gets_no_trial_entitlement(): void
    {
        $this->google('g-trial', 'trial.user@example.test');
        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');
        $this->hitCallback();

        // ADR-018: free trials are retired; a new learner is simply on the FREE plan.
        $user = User::where('email', 'trial.user@example.test')->firstOrFail();
        $this->assertSame(0, UserEntitlement::where('user_id', $user->id)->count());
    }

    public function test_new_user_is_created_verified_signed_in_and_audited(): void
    {
        $this->google('g-1', 'New.User@Example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');

        $user = User::where('email', 'new.user@example.test')->firstOrFail();
        $this->assertSame(Role::CUSTOMER, $user->role);
        $this->assertSame('Ann Lee', $user->name);
        $this->assertTrue($user->hasVerifiedEmail());
        $this->assertNotNull($user->last_login_at);
        $this->assertSame('en', $user->locale);
        $this->assertFalse($user->isOnboarded()); // gated like an email sign-up (ADR-014)
        $this->assertFalse(Hash::check('', $user->password));
        $this->assertDatabaseHas('social_accounts', ['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-1', 'email' => 'new.user@example.test']);
        $this->assertAuthenticatedAs($user, 'web');
        Notification::assertNothingSent();

        $registered = AuditLog::where('action', 'auth.registered')->where('subject_id', $user->id)->firstOrFail();
        $this->assertSame(['via' => 'google'], $registered->after);
        $login = AuditLog::where('action', 'auth.login')->where('subject_id', $user->id)->firstOrFail();
        $this->assertSame(['via' => 'google'], $login->after);
    }

    public function test_new_user_with_unverified_google_email_is_refused(): void
    {
        $this->google('g-2', 'unverified@example.test', verified: false);

        $this->assertSocialError($this->hitCallback(), 'unverified_email');
        $this->assertSame(0, User::count());
        $this->assertSame(0, SocialAccount::count());
        Notification::assertNothingSent();
    }

    public function test_existing_social_account_signs_in_its_user(): void
    {
        $user = $this->customer(['email' => 'ann@example.test']);
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-ann']);
        // The provider email may have changed since linking: the identity, not the email, decides.
        $this->google('g-ann', 'someone-else@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');

        $this->assertAuthenticatedAs($user, 'web');
        $this->assertSame(1, User::count());
    }

    public function test_verified_email_auto_links_to_existing_account(): void
    {
        $user = $this->customer(['email' => 'ann@example.test']);
        $this->google('g-ann', 'ANN@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');

        $this->assertAuthenticatedAs($user, 'web');
        $this->assertDatabaseHas('social_accounts', ['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-ann']);
        $this->assertTrue(Hash::check(self::PASSWORD, $user->fresh()->password), 'existing password is untouched');
        $this->assertSame(['via' => 'google'], AuditLog::where('action', 'auth.social_linked')->firstOrFail()->after);
    }

    public function test_facebook_never_auto_links_to_an_existing_account(): void
    {
        $this->customer(['email' => 'ann@example.test']);
        User::factory()->unverified()->create(['email' => 'bob@example.test']);

        $this->fakeProvider('facebook', $this->identity('fb-ann', 'ann@example.test'));
        $this->assertSocialError($this->hitCallback('facebook'), 'link_required');

        $this->fakeProvider('facebook', $this->identity('fb-bob', 'bob@example.test'));
        $this->assertSocialError($this->hitCallback('facebook'), 'link_required');

        $this->assertSame(0, SocialAccount::count());
        $this->assertSame(0, AuditLog::where('action', 'auth.social_linked')->count());
    }

    public function test_facebook_creates_new_accounts_and_signs_in_linked_identities(): void
    {
        $this->fakeProvider('facebook', $this->identity('fb-new', 'fresh@example.test'));
        $this->hitCallback('facebook')->assertRedirect(self::FRONTEND.'/dashboard');
        $user = User::where('email', 'fresh@example.test')->firstOrFail();
        $this->assertTrue($user->hasVerifiedEmail());

        auth('web')->logout();
        $this->hitCallback('facebook')->assertRedirect(self::FRONTEND.'/dashboard');
        $this->assertAuthenticatedAs($user, 'web');
    }

    public function test_auto_link_is_refused_when_the_account_has_another_identity_of_this_provider(): void
    {
        $user = $this->customer(['email' => 'ann@example.test']);
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-old']);
        $this->google('g-new', 'ann@example.test');

        $this->assertSocialError($this->hitCallback(), 'failed');
        $this->assertSame(['g-old'], SocialAccount::pluck('provider_user_id')->all());
    }

    // --- Claiming an unverified local account (owner decision A) ---------------------------------------------------

    private function seedHijackerState(User $user): void
    {
        config(['session.driver' => 'database']);
        foreach (['a', 'b'] as $k) {
            DB::table('sessions')->insert(['id' => str_repeat($k, 40), 'user_id' => $user->id, 'payload' => '', 'last_activity' => time()]);
        }
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'facebook', 'provider_user_id' => 'fb-hijacker']);
        DB::table('password_reset_tokens')->insert(['email' => $user->email, 'token' => Hash::make('t'), 'created_at' => now()]);
        $user->forceFill(['nickname' => 'Hijacker'])->save();
    }

    private function assertClaimed(User $user): void
    {
        $fresh = $user->fresh();
        $this->assertAuthenticatedAs($fresh, 'web');
        $this->assertTrue($fresh->hasVerifiedEmail());
        $this->assertFalse(Hash::check(self::PASSWORD, $fresh->password), 'the old password no longer works');
        $this->assertNotSame($user->remember_token, $fresh->remember_token);
        $this->assertSame(0, DB::table('sessions')->whereIn('id', [str_repeat('a', 40), str_repeat('b', 40)])->count());
        $this->assertSame(
            [['google', 'g-owner']],
            SocialAccount::where('user_id', $user->id)->get()->map(fn ($a) => [$a->provider, $a->provider_user_id])->all(),
        );
        $this->assertSame(0, DB::table('password_reset_tokens')->where('email', $fresh->email)->count());
        // The previous registrant's onboarding answers are wiped: the owner re-does the survey (ADR-014).
        $this->assertFalse($fresh->isOnboarded());
        foreach (['nickname', 'date_of_birth', 'gender', 'avatar_emoji', 'avatar_id', 'avatar_image_path', 'target_band', 'exam_date', 'study_purpose', 'current_level'] as $field) {
            $this->assertNull($fresh->getAttributes()[$field], $field);
        }
        $audit = AuditLog::where('action', 'auth.social_claimed_unverified')->where('subject_id', $user->id)->firstOrFail();
        $this->assertSame(['via' => 'google'], $audit->after);
        $this->assertNotNull($audit->ip_address);
    }

    public function test_verified_google_email_claims_an_unverified_account(): void
    {
        Storage::fake('local');
        $user = User::factory()->unverified()->create([
            'email' => 'victim@example.test',
            'password' => self::PASSWORD,
            'avatar_id' => null,
        ]);
        $path = "avatars/{$user->id}/avatar-".str_repeat('a', 32).'.png';
        $user->forceFill(['avatar_image_path' => $path])->save();
        Storage::disk('local')->put($path, 'private image');
        $this->seedHijackerState($user);
        $this->google('g-owner', 'victim@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');

        $this->assertClaimed($user);
        Storage::disk('local')->assertMissing($path);
        auth('web')->logout();
        $this->postJson('/api/v1/auth/login', ['email' => 'victim@example.test', 'password' => self::PASSWORD])
            ->assertStatus(422)->assertJsonPath('errors.email.0', 'Invalid credentials.');
    }

    public function test_claim_after_an_email_change_to_the_victims_address(): void
    {
        // A hijacker signs up with their own address, then changes it to the victim's (unverified after the change).
        $user = $this->customer(['email' => 'hijacker@example.test']);
        $this->actingAs($user, 'web');
        $this->patchJson('/api/v1/me', ['email' => 'victim@example.test', 'current_password' => self::PASSWORD])->assertOk();
        $this->assertFalse($user->fresh()->hasVerifiedEmail());
        auth('web')->logout();
        $this->seedHijackerState($user->fresh());
        $this->google('g-owner', 'victim@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');

        $this->assertClaimed($user);
    }

    public function test_unverified_admin_or_suspended_account_is_never_claimed(): void
    {
        User::factory()->admin()->unverified()->create(['email' => 'boss@example.test']);
        $this->google('g-boss', 'boss@example.test');
        $this->assertSocialError($this->hitCallback(), 'link_admin');

        User::factory()->suspended()->unverified()->create(['email' => 'sus@example.test']);
        $this->google('g-sus', 'sus@example.test');
        $this->assertSocialError($this->hitCallback(), 'suspended');

        $this->assertSame(0, SocialAccount::count());
        $this->assertSame(0, AuditLog::where('action', 'auth.social_claimed_unverified')->count());
    }

    public function test_unverified_provider_email_matching_an_account_is_refused(): void
    {
        $this->customer(['email' => 'ann@example.test']);
        $this->google('g-x', 'ann@example.test', verified: false);

        $this->assertSocialError($this->hitCallback(), 'link_required');
        $this->assertSame(0, SocialAccount::count());
    }

    public function test_facebook_without_email_is_refused_and_nothing_is_created(): void
    {
        $this->fakeProvider('facebook', $this->identity('fb-1', null));

        $this->assertSocialError($this->hitCallback('facebook'), 'no_email');
        $this->assertSame(0, User::count());
        $this->assertSame(0, SocialAccount::count());
    }

    public function test_admin_email_is_never_auto_linked(): void
    {
        User::factory()->admin()->create(['email' => 'boss@example.test']);
        $this->google('g-boss', 'boss@example.test');

        $this->assertSocialError($this->hitCallback(), 'link_admin');
        $this->assertSame(0, SocialAccount::count());
    }

    public function test_suspended_user_is_blocked(): void
    {
        $user = User::factory()->suspended()->create();
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-s']);
        $this->google('g-s', $user->email);

        $this->assertSocialError($this->hitCallback(), 'suspended');
        $this->assertNull($user->fresh()->last_login_at);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.login_blocked_suspended', 'subject_id' => $user->id]);
    }

    public function test_suspended_account_is_not_linked_on_the_auto_link_path(): void
    {
        $user = User::factory()->suspended()->create(['email' => 'sus@example.test']);
        $this->google('g-sus', 'sus@example.test');

        $this->assertSocialError($this->hitCallback(), 'suspended');

        $this->assertSame(0, SocialAccount::count());
        $this->assertSame(0, AuditLog::where('action', 'auth.social_linked')->count());
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.login_blocked_suspended', 'subject_id' => $user->id]);
    }

    public function test_known_identity_of_an_admin_does_not_sign_in(): void
    {
        $admin = User::factory()->admin()->create();
        SocialAccount::create(['user_id' => $admin->id, 'provider' => 'google', 'provider_user_id' => 'g-adm']);
        $this->google('g-adm', $admin->email);

        $this->assertSocialError($this->hitCallback(), 'link_admin');
        $this->assertNull($admin->fresh()->last_login_at);
    }

    public function test_link_to_soft_deleted_user_is_refused(): void
    {
        $user = $this->customer(['email' => 'gone@example.test']);
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-gone']);
        $user->delete();

        $this->google('g-gone', 'gone@example.test');
        $this->assertSocialError($this->hitCallback(), 'failed');

        // Same email, new identity: no new account, no link.
        $this->google('g-other', 'gone@example.test');
        $this->assertSocialError($this->hitCallback(), 'failed');
        $this->assertSame(1, SocialAccount::count());
    }

    public function test_denied_consent_redirects_with_cancelled(): void
    {
        $this->assertSocialError($this->hitCallback('google', ['error' => 'access_denied', 'state' => 'x']), 'cancelled');
    }

    public function test_signed_out_error_keeps_the_safe_next(): void
    {
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/packages?sort=price'))->assertStatus(302);

        $this->hitCallback('google', ['error' => 'access_denied'])
            ->assertRedirect(self::FRONTEND.'/login?social_error=cancelled&next='.rawurlencode('/packages?sort=price'));
        $this->assertGuest('web');
    }

    public function test_throttled_routes_redirect_to_the_login_page(): void
    {
        for ($i = 0; $i < 20; $i++) {
            $this->get('/api/v1/auth/google/redirect')->assertStatus(302);
        }

        $this->get('/api/v1/auth/google/redirect')->assertRedirect(self::FRONTEND.'/login?social_error=rate_limited');
        $this->hitCallback()->assertRedirect(self::FRONTEND.'/login?social_error=rate_limited');
    }

    public function test_state_mismatch_redirects_with_failed(): void
    {
        // Real Socialite driver: the session has no matching state.
        $this->withSession(['state' => 'expected-state']);

        $this->assertSocialError($this->hitCallback('google', ['code' => 'c', 'state' => 'forged']), 'failed');
        $this->assertSame(0, User::count());
    }

    public function test_session_is_regenerated_on_social_sign_in(): void
    {
        $this->withSession(['probe' => 1]);
        $before = session()->getId();
        $this->google('g-1', 'new@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');

        $this->assertNotSame($before, session()->getId());
    }

    public function test_safe_next_is_kept_through_the_round_trip(): void
    {
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/packages?sort=price#top'))->assertStatus(302);
        $this->google('g-1', 'new@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/packages?sort=price#top');
    }

    public function test_unsafe_next_is_ignored(): void
    {
        foreach (['//evil.example', 'https://evil.example', '/\\evil.example', '/login'] as $i => $next) {
            auth('web')->logout();
            $this->get('/api/v1/auth/google/redirect?next='.urlencode($next))->assertStatus(302);
            $this->google("g-$i", "u$i@example.test");

            $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');
        }
    }

    public function test_admin_landing_and_admin_next(): void
    {
        $admin = User::factory()->admin()->make();
        $this->assertSame('/admin', SocialSignInService::landingPath(null, $admin));
        $this->assertSame('/admin/orders', SocialSignInService::landingPath('/admin/orders', $admin));

        // A customer never lands on an /admin path, even when asked to (whatever the case or encoding).
        foreach (['/admin/orders', '/ADMIN', '/Admin/orders', '/%61dmin', '/%41DMIN/x'] as $i => $next) {
            auth('web')->logout();
            $this->get('/api/v1/auth/google/redirect?next='.urlencode($next))->assertStatus(302);
            $this->google("g-c$i", "cust$i@example.test");
            $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard');
        }
    }

    // --- Connect while signed in ------------------------------------------------------------------------------------

    public function test_signed_in_user_connects_a_provider_with_a_different_email(): void
    {
        $user = $this->customer(['email' => 'ann@example.test']);
        $this->actingAs($user, 'web');
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/dashboard/profile'));
        $this->google('g-ann', 'ann.personal@gmail.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard/profile');

        $this->assertDatabaseHas('social_accounts', ['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-ann']);
        $this->assertSame(1, User::count());
        $this->assertSame(0, AuditLog::where('action', 'auth.login')->count());
    }

    public function test_connect_identity_owned_by_another_user_is_refused(): void
    {
        $other = $this->customer();
        SocialAccount::create(['user_id' => $other->id, 'provider' => 'google', 'provider_user_id' => 'g-taken']);
        $user = $this->customer();
        $this->actingAs($user, 'web');
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/dashboard/profile'));
        $this->google('g-taken', 'x@example.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard/profile?social_error=already_linked');
        $this->assertAuthenticatedAs($user, 'web');
        $this->assertSame(0, $user->socialAccounts()->count());
    }

    public function test_connect_while_email_unverified_is_refused(): void
    {
        $user = User::factory()->unverified()->create();
        $this->actingAs($user, 'web');
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/dashboard/profile'));
        $this->google('g-u', 'u@gmail.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard/profile?social_error=verify_email');
        $this->assertAuthenticatedAs($user, 'web');
        $this->assertSame(0, SocialAccount::count());
    }

    public function test_connect_a_second_identity_of_the_same_provider_is_refused(): void
    {
        $user = $this->customer();
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-first']);
        $this->actingAs($user, 'web');
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/dashboard/profile'));
        $this->google('g-second', 'second@gmail.test');

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/dashboard/profile?social_error=already_linked');
        $this->assertSame(['g-first'], SocialAccount::pluck('provider_user_id')->all());
    }

    public function test_suspended_signed_in_user_connecting_is_signed_out(): void
    {
        $user = User::factory()->suspended()->create();
        $this->actingAs($user, 'web');
        $this->google('g-s', 'x@gmail.test');

        $this->assertSocialError($this->hitCallback(), 'suspended');
        $this->assertSame(0, SocialAccount::count());
    }

    public function test_cancel_in_connect_mode_returns_to_the_profile(): void
    {
        $user = $this->customer();
        $this->actingAs($user, 'web');
        $this->get('/api/v1/auth/google/redirect?next='.urlencode('/dashboard/profile'));

        $this->hitCallback('google', ['error' => 'access_denied'])
            ->assertRedirect(self::FRONTEND.'/dashboard/profile?social_error=cancelled');
        $this->assertAuthenticatedAs($user, 'web');
    }

    public function test_admin_cannot_connect_a_provider(): void
    {
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin, 'web');
        $this->google('g-adm', $admin->email);

        $this->hitCallback()->assertRedirect(self::FRONTEND.'/admin?social_error=link_admin');
        $this->assertSame(0, SocialAccount::count());
    }

    // --- Linked accounts API ----------------------------------------------------------------------------------------

    public function test_list_and_unlink_social_accounts(): void
    {
        $user = $this->customer();
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'g-1', 'email' => 'a@gmail.test']);
        SocialAccount::create(['user_id' => $user->id, 'provider' => 'facebook', 'provider_user_id' => 'f-1']);
        $other = $this->customer();
        SocialAccount::create(['user_id' => $other->id, 'provider' => 'google', 'provider_user_id' => 'g-2']);

        $this->actingAs($user, 'web');
        $this->getJson('/api/v1/me/social-accounts')->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.provider', 'facebook')
            ->assertJsonPath('data.1.provider', 'google')
            ->assertJsonPath('data.1.email', 'a@gmail.test')
            ->assertJsonStructure(['data' => [['provider', 'email', 'linked_at']]]);

        $this->deleteJson('/api/v1/me/social-accounts/google')->assertNoContent();
        $this->assertDatabaseMissing('social_accounts', ['user_id' => $user->id, 'provider' => 'google']);
        $this->assertDatabaseHas('social_accounts', ['user_id' => $other->id, 'provider' => 'google']);
        $this->assertSame(['via' => 'google'], AuditLog::where('action', 'auth.social_unlinked')->firstOrFail()->after);

        $this->deleteJson('/api/v1/me/social-accounts/google')->assertNotFound();
        $this->deleteJson('/api/v1/me/social-accounts/twitter')->assertNotFound();
    }

    public function test_linked_accounts_api_requires_authentication(): void
    {
        $this->getJson('/api/v1/me/social-accounts')->assertUnauthorized();
        $this->deleteJson('/api/v1/me/social-accounts/google')->assertUnauthorized();
    }

    // --- next validation (mirrors the SPA's getSafeNext) -----------------------------------------------------------

    public static function nextCases(): array
    {
        return [
            ['/dashboard', '/dashboard'],
            ['/packages?x=1#y', '/packages?x=1#y'],
            ['/', '/'],
            [null, null],
            ['', null],
            ['dashboard', null],
            ['//evil.example', null],
            ['/\\evil.example', null],
            ['/%5Cevil.example', null],
            ['/%2F%2Fevil.example', null],
            ['https://evil.example', null],
            ['/x?u=https://evil.example', null],
            ["/a\nb", null],
            ['/a b', null],
            ['/login', null],
            ['/login/', null],
            ['/register?x=1', null],
            ['/reset-password/abc', null],
            ['/x/../login', null],
            ['/'.str_repeat('a', 600), null],
        ];
    }

    #[DataProvider('nextCases')]
    public function test_safe_next_rules(?string $raw, ?string $expected): void
    {
        $this->assertSame($expected, SocialSignInService::safeNext($raw));
    }
}
