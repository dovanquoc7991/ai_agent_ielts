<?php

namespace App\Services\Auth;

use App\Enums\Role;
use App\Enums\SocialProvider;
use App\Enums\UserStatus;
use App\Http\Requests\Api\V1\ProfileFieldRules;
use App\Http\Requests\Api\V1\UpdateProfileRequest;
use App\Models\SocialAccount;
use App\Models\User;
use App\Services\Account\AvatarImageService;
use App\Support\AuditLogger;
use App\Support\UserSessions;
use Illuminate\Auth\Events\Registered;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Socialite\AbstractUser as ProviderUser;

/**
 * Google / Facebook sign-in account resolution (ADR-012).
 *
 * resolve() returns the user to sign in, or a `social_error` code string the controller sends back to the SPA.
 */
class SocialSignInService
{
    private const MAX_NEXT_LENGTH = 512;

    /** SPA pages a sign-in must never land on (mirrors frontend features/auth/redirect.ts). */
    private const AUTH_PATHS = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email'];

    /**
     * @param  User|null  $current  the user already signed in to this session ("Connect" from the profile page)
     * @return User|string the user, or a social_error code
     */
    public function resolve(SocialProvider $provider, ProviderUser $identity, ?User $current, Request $request): User|string
    {
        try {
            return $this->attempt($provider, $identity, $current, $request);
        } catch (UniqueConstraintViolationException) {
            // A concurrent callback created the same link or user first: resolve again against the committed rows.
            try {
                return $this->attempt($provider, $identity, $current, $request);
            } catch (UniqueConstraintViolationException) {
                return 'failed';
            }
        }
    }

    /**
     * Relative, same-origin path or null (same rules as the SPA's getSafeNext). Admin-only paths are checked
     * later, once the user is known (see landingPath()).
     */
    public static function safeNext(mixed $raw): ?string
    {
        if (! is_string($raw) || ! self::passesTextRules($raw)) {
            return null;
        }
        $decoded = rawurldecode($raw);
        if (! self::passesTextRules($decoded)) {
            return null;
        }
        foreach ([$raw, $decoded] as $value) {
            $path = preg_split('/[?#]/', $value, 2)[0];
            // No dot segments: "/x/../login" must not sneak past the auth-path check.
            if (preg_match('#(^|/)\.{1,2}(/|$)#', $path)) {
                return null;
            }
            $normalized = rtrim($path, '/') ?: '/';
            foreach (self::AUTH_PATHS as $auth) {
                if ($normalized === $auth || str_starts_with($normalized, $auth.'/')) {
                    return null;
                }
            }
        }

        return $raw;
    }

    /** Where the SPA should land: the safe next (admin paths only for admins) or the role's default page. */
    public static function landingPath(?string $next, User $user): string
    {
        if ($next !== null) {
            // Case and percent-encoding must not hide an admin path ("/ADMIN", "/%61dmin").
            $path = strtolower(rawurldecode(preg_split('/[?#]/', $next, 2)[0]));
            $isAdminPath = $path === '/admin' || str_starts_with($path, '/admin/');
            if (! $isAdminPath || $user->isAdmin()) {
                return $next;
            }
        }

        return $user->isAdmin() ? '/admin' : '/dashboard';
    }

    private static function passesTextRules(string $value): bool
    {
        if ($value === '' || strlen($value) > self::MAX_NEXT_LENGTH || $value[0] !== '/') {
            return false;
        }
        if (isset($value[1]) && ($value[1] === '/' || $value[1] === '\\')) {
            return false;
        }
        if (str_contains($value, '\\') || str_contains($value, '://') || preg_match('/[\x00-\x1f\x7f]/', $value)) {
            return false;
        }

        return ! preg_match('/\s/', explode('?', $value, 2)[0]);
    }

    private function attempt(SocialProvider $provider, ProviderUser $identity, ?User $current, Request $request): User|string
    {
        $providerUserId = trim((string) $identity->getId());
        if ($providerUserId === '' || strlen($providerUserId) > 191) {
            return 'failed';
        }

        $email = Str::lower(trim((string) $identity->getEmail()));
        if ($email !== '' && (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false)) {
            return 'failed';
        }

        $link = SocialAccount::query()
            ->where('provider', $provider->value)
            ->where('provider_user_id', $providerUserId)
            ->first();

        if ($current !== null) {
            return $this->connect($provider, $providerUserId, $email ?: null, $link, $current, $request);
        }

        // 1. Known identity signs in its user (never a soft-deleted one, never an admin: admins use a password).
        if ($link !== null) {
            $user = User::withTrashed()->find($link->user_id);
            if ($user === null || $user->trashed()) {
                return 'failed';
            }

            return $user->isAdmin() ? 'link_admin' : $user; // a suspended user is refused by the controller
        }

        // 2. No email (Facebook account without one): refuse, create nothing.
        if ($email === '') {
            return 'no_email';
        }

        $verified = $this->emailVerified($provider, $identity);
        $existing = User::withTrashed()->where('email', $email)->first();
        if ($existing !== null) {
            return $this->matchExisting($provider, $providerUserId, $email, $verified, $existing, $request);
        }

        // 3. New customer account, only for a provider-confirmed email.
        if (! $verified) {
            return 'unverified_email';
        }

        return $this->register($provider, $identity, $providerUserId, $email, $request);
    }

    /** The provider email belongs to an existing account: link it, claim it, or refuse (ADR-012). */
    private function matchExisting(SocialProvider $provider, string $providerUserId, string $email, bool $verified, User $existing, Request $request): User|string
    {
        if ($existing->trashed()) {
            return 'failed';
        }
        // Checked before anything is written: a suspended account gets no link row.
        if ($existing->status === UserStatus::SUSPENDED) {
            AuditLogger::record('auth.login_blocked_suspended', null, $request, ['via' => $provider->value], $existing);

            return 'suspended';
        }
        if ($existing->isAdmin()) {
            return 'link_admin';
        }
        // Facebook never auto-links: sign in with the password, then Connect from the profile.
        // An unconfirmed provider email would let anyone claim the account.
        if ($provider === SocialProvider::FACEBOOK || ! $verified) {
            return 'link_required';
        }

        if ($existing->email_verified_at === null) {
            return $this->claimUnverified($provider, $providerUserId, $email, $existing, $request);
        }

        if ($existing->socialAccounts()->where('provider', $provider->value)->exists()) {
            return 'failed'; // the account already has a different identity of this provider
        }
        $this->link($existing, $provider, $providerUserId, $email, $request);

        return $existing;
    }

    /**
     * The provider proved ownership of an email that the local account never confirmed. Whoever registered it
     * (possibly a pre-hijacker) loses every credential: password, remember token, other links, reset tokens and
     * sessions, and their onboarding answers. The provider identity becomes the account's only way in until the owner sets a password.
     */
    private function claimUnverified(SocialProvider $provider, string $providerUserId, string $email, User $user, Request $request): User
    {
        $avatarImagePath = $user->avatar_image_path;
        DB::transaction(function () use ($provider, $providerUserId, $email, $user) {
            $user->forceFill([
                'password' => Str::random(64), // unusable; "Forgot password" sets a real one
                'remember_token' => Str::random(60),
                'email_verified_at' => now(),
                // The onboarding answers were given by whoever registered the email: the owner starts over (ADR-014).
                ...array_fill_keys([...ProfileFieldRules::FIELDS, ...UpdateProfileRequest::STUDY_GOALS], null),
                'nickname' => null,
                'avatar_image_path' => null,
                'onboarding_completed_at' => null,
            ])->save();
            $user->recordTermsAcceptance();
            $user->socialAccounts()->delete();
            DB::table(config('auth.passwords.users.table', 'password_reset_tokens'))->where('email', $email)->delete();
            $user->socialAccounts()->create([
                'provider' => $provider->value,
                'provider_user_id' => $providerUserId,
                'email' => $email,
            ]);
        });

        app(AvatarImageService::class)->delete($user, $avatarImagePath);
        UserSessions::revokeOthers($user, null); // the visitor is not signed in yet: every existing session ends
        AuditLogger::record('auth.social_claimed_unverified', $user, $request, ['via' => $provider->value], $user);

        return $user;
    }

    /** Signed-in user links another provider explicitly (no email matching). */
    private function connect(SocialProvider $provider, string $providerUserId, ?string $email, ?SocialAccount $link, User $current, Request $request): User|string
    {
        if ($current->isAdmin()) {
            return 'link_admin'; // admins sign in with a password only
        }
        if ($current->email_verified_at === null) {
            return 'verify_email'; // an unconfirmed account may be a pre-hijack: no extra way in until verified
        }
        if ($link !== null) {
            return $link->user_id === $current->id ? $current : 'already_linked';
        }
        if ($current->socialAccounts()->where('provider', $provider->value)->exists()) {
            return 'already_linked';
        }
        $this->link($current, $provider, $providerUserId, $email, $request);

        return $current;
    }

    private function link(User $user, SocialProvider $provider, string $providerUserId, ?string $email, Request $request): void
    {
        $user->socialAccounts()->create([
            'provider' => $provider->value,
            'provider_user_id' => $providerUserId,
            'email' => $email,
        ]);
        AuditLogger::record('auth.social_linked', $user, $request, ['via' => $provider->value], $user);
    }

    /** Only called for a provider-confirmed email, so the account starts verified. */
    private function register(SocialProvider $provider, ProviderUser $identity, string $providerUserId, string $email, Request $request): User
    {
        $user = DB::transaction(function () use ($provider, $identity, $providerUserId, $email) {
            $user = new User([
                'name' => $this->displayName($identity, $email),
                'email' => $email,
                'password' => Str::random(64), // unusable; "Forgot password" sets a real one
                'locale' => app()->getLocale(),
            ]);
            // Role, status and verification are set server-side only.
            $user->forceFill([
                'role' => Role::CUSTOMER,
                'status' => UserStatus::ACTIVE,
                'email_verified_at' => now(),
            ])->save();
            // The sign-up screen says that continuing with a provider accepts the terms.
            $user->recordTermsAcceptance();

            $user->socialAccounts()->create([
                'provider' => $provider->value,
                'provider_user_id' => $providerUserId,
                'email' => $email,
            ]);

            return $user;
        });

        event(new Registered($user)); // the email is verified, so no verification email is sent
        AuditLogger::record('auth.registered', $user, $request, ['via' => $provider->value], $user);

        return $user;
    }

    /** Google reports email_verified; Facebook only returns confirmed emails, so a returned email counts. */
    private function emailVerified(SocialProvider $provider, ProviderUser $identity): bool
    {
        return match ($provider) {
            SocialProvider::GOOGLE => in_array($identity->getRaw()['email_verified'] ?? false, [true, 'true', 1, '1'], true),
            SocialProvider::FACEBOOK => filled($identity->getEmail()),
        };
    }

    private function displayName(ProviderUser $identity, string $email): string
    {
        $name = trim(strip_tags((string) $identity->getName()));
        if (mb_strlen($name) < 2) {
            $name = Str::before($email, '@');
        }

        return Str::limit($name, 120, '');
    }
}
