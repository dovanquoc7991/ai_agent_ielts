<?php

namespace Tests\Feature\Auth;

use App\Enums\Role;
use App\Models\AuditLog;
use App\Notifications\VerifyEmailNotification;
use App\Support\UserSessions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

class ProfileSessionTest extends AuthTestCase
{
    public function test_me_requires_auth_and_hides_sensitive_fields(): void
    {
        $this->assertEnvelope($this->getJson('/api/v1/me'), 401, 'unauthenticated');

        $user = $this->customer();
        $r = $this->actingAs($user)->getJson('/api/v1/me')->assertOk();
        $r->assertJsonPath('data.role', 'CUSTOMER')->assertJsonPath('data.email_verified', true)->assertJsonPath('data.nickname', null);
        $this->assertEqualsCanonicalizing(
            ['id', 'name', 'nickname', 'email', 'phone', 'locale', 'role', 'email_verified', 'email_verified_at', 'created_at',
                'avatar_emoji', 'avatar_id', 'avatar_image_url', 'date_of_birth', 'gender', 'learning_goals', 'onboarding_completed'],
            array_keys($r->json('data'))
        );
        $this->assertEqualsCanonicalizing(['target_band', 'exam_date', 'study_purpose', 'current_level', 'daily_study_minutes', 'weekly_study_minutes', 'monthly_study_minutes'], array_keys($r->json('data.learning_goals')));
        // The session probe returns the very same User object.
        $this->assertSame($r->json('data'), $this->getJson('/api/v1/auth/session')->assertOk()->json('data'));
        $this->assertStringNotContainsString('password', $r->getContent());
        $this->assertStringNotContainsString('remember_token', $r->getContent());
    }

    public function test_profile_update_persists_and_ignores_role_status(): void
    {
        $user = $this->customer();
        $this->actingAs($user)->patchJson('/api/v1/me', [
            'name' => ' <b>New Name</b> ', 'phone' => '+1 (555) 123-4567', 'locale' => 'en-US', 'role' => 'ADMIN', 'status' => 'SUSPENDED',
        ])->assertOk()->assertJsonPath('data.name', 'New Name')->assertJsonPath('data.phone', '+1 (555) 123-4567');

        $fresh = $user->fresh();
        $this->assertSame('New Name', $fresh->name);
        $this->assertSame('en-US', $fresh->locale);
        $this->assertSame(Role::CUSTOMER, $fresh->role);
        $this->assertSame('ACTIVE', $fresh->status->value);
    }

    public function test_study_goals_default_to_null_then_set_and_clear(): void
    {
        $user = $this->customer();
        $other = $this->customer();
        $this->actingAs($user)->getJson('/api/v1/me')->assertOk()
            ->assertJsonPath('data.learning_goals.daily_study_minutes', null)
            ->assertJsonPath('data.learning_goals.weekly_study_minutes', null)
            ->assertJsonPath('data.learning_goals.monthly_study_minutes', null);

        $this->patchJson('/api/v1/me', ['daily_study_minutes' => 90, 'weekly_study_minutes' => 600, 'monthly_study_minutes' => 2400])
            ->assertOk()
            ->assertJsonPath('data.learning_goals.daily_study_minutes', 90)
            ->assertJsonPath('data.learning_goals.weekly_study_minutes', 600)
            ->assertJsonPath('data.learning_goals.monthly_study_minutes', 2400);
        $this->assertStringContainsString('"daily_study_minutes":90,', $this->getJson('/api/v1/me')->getContent());

        // Other fields and unsent goals are untouched; null clears one value.
        $this->patchJson('/api/v1/me', ['weekly_study_minutes' => null])->assertOk()
            ->assertJsonPath('data.learning_goals.daily_study_minutes', 90)
            ->assertJsonPath('data.learning_goals.weekly_study_minutes', null)
            ->assertJsonPath('data.learning_goals.monthly_study_minutes', 2400);
        $this->patchJson('/api/v1/me', ['name' => 'Renamed'])->assertOk()
            ->assertJsonPath('data.learning_goals.daily_study_minutes', 90);
        $this->patchJson('/api/v1/me', ['daily_study_minutes' => null, 'monthly_study_minutes' => null])->assertOk()
            ->assertJsonPath('data.learning_goals.daily_study_minutes', null)
            ->assertJsonPath('data.learning_goals.monthly_study_minutes', null);

        $o = $other->fresh();
        $this->assertNull($o->daily_study_minutes);
        $this->assertNull($o->weekly_study_minutes);
        $this->assertNull($o->monthly_study_minutes);
    }

    public function test_study_goal_bounds(): void
    {
        $this->actingAs($this->customer());
        foreach ([
            ['daily_study_minutes', 4], ['daily_study_minutes', 721], ['daily_study_minutes', 'abc'], ['daily_study_minutes', 60.5],
            ['weekly_study_minutes', 4], ['weekly_study_minutes', 5041],
            ['monthly_study_minutes', 4], ['monthly_study_minutes', 21601],
        ] as [$field, $value]) {
            $this->patchJson('/api/v1/me', [$field => $value])->assertStatus(422)->assertJsonValidationErrors($field);
        }
        $this->patchJson('/api/v1/me', ['daily_study_minutes' => 5, 'weekly_study_minutes' => 5, 'monthly_study_minutes' => 5])->assertOk();
        $this->patchJson('/api/v1/me', ['daily_study_minutes' => 720, 'weekly_study_minutes' => 5040, 'monthly_study_minutes' => 21600])->assertOk();
    }

    public function test_study_goal_cross_field_rules_use_stored_values(): void
    {
        $user = $this->customer();
        $this->actingAs($user);
        $this->patchJson('/api/v1/me', ['daily_study_minutes' => 60, 'weekly_study_minutes' => 30])
            ->assertStatus(422)->assertJsonValidationErrors('weekly_study_minutes');
        $this->patchJson('/api/v1/me', ['weekly_study_minutes' => 400, 'monthly_study_minutes' => 300])
            ->assertStatus(422)->assertJsonValidationErrors('monthly_study_minutes');
        $this->assertNull($user->fresh()->weekly_study_minutes);

        $this->patchJson('/api/v1/me', ['daily_study_minutes' => 60, 'weekly_study_minutes' => 400, 'monthly_study_minutes' => 1600])->assertOk();
        // Raising daily above the stored weekly fails on the field sent.
        $this->patchJson('/api/v1/me', ['daily_study_minutes' => 500])->assertStatus(422)->assertJsonValidationErrors('daily_study_minutes');
        // Lowering monthly below the stored weekly fails.
        $this->patchJson('/api/v1/me', ['monthly_study_minutes' => 300])->assertStatus(422)->assertJsonValidationErrors('monthly_study_minutes');
        // Null on one side skips the rule.
        $this->patchJson('/api/v1/me', ['weekly_study_minutes' => null, 'daily_study_minutes' => 700])->assertOk();
        $this->assertSame(700, $user->fresh()->daily_study_minutes);
    }

    public function test_profile_validation(): void
    {
        $this->actingAs($this->customer());
        $this->patchJson('/api/v1/me', ['phone' => 'abc'])->assertStatus(422)->assertJsonValidationErrors('phone');
        $this->patchJson('/api/v1/me', ['locale' => 'english'])->assertStatus(422)->assertJsonValidationErrors('locale');
        $this->patchJson('/api/v1/me', ['name' => ''])->assertStatus(422)->assertJsonValidationErrors('name');
    }

    public function test_nickname_is_optional_cleaned_and_clearable(): void
    {
        $user = $this->customer(['name' => 'Nguyen Thi Lan']);
        $this->actingAs($user);

        // Set: trimmed and tags stripped like `name`; the full name is untouched.
        $this->patchJson('/api/v1/me', ['nickname' => '  <b>Lan</b>  '])->assertOk()
            ->assertJsonPath('data.nickname', 'Lan')->assertJsonPath('data.name', 'Nguyen Thi Lan');
        $this->assertSame('Lan', $user->fresh()->nickname);

        // "0" is a value, not an empty nickname.
        $this->patchJson('/api/v1/me', ['nickname' => '0'])->assertOk()->assertJsonPath('data.nickname', '0');
        $this->patchJson('/api/v1/me', ['nickname' => 'Lan'])->assertOk();

        // Omitted: kept.
        $this->patchJson('/api/v1/me', ['phone' => '0901234567'])->assertOk()->assertJsonPath('data.nickname', 'Lan');

        // Exactly 60 characters (multibyte) is accepted.
        $max = str_repeat('Ạ', 60);
        $this->patchJson('/api/v1/me', ['nickname' => $max])->assertOk()->assertJsonPath('data.nickname', $max);

        // Clear: null, an empty string, whitespace or tags-only all store null.
        foreach ([null, '', '   ', '<b></b>'] as $empty) {
            $this->patchJson('/api/v1/me', ['nickname' => 'Lan'])->assertOk();
            $this->patchJson('/api/v1/me', ['nickname' => $empty])->assertOk()->assertJsonPath('data.nickname', null);
            $this->assertNull($user->fresh()->nickname, var_export($empty, true));
        }
    }

    public function test_nickname_validation(): void
    {
        $user = $this->customer();
        $this->actingAs($user);

        $this->patchJson('/api/v1/me', ['nickname' => str_repeat('a', 61)])->assertStatus(422)
            ->assertJsonPath('errors.nickname.0', 'The nickname field must not be greater than 60 characters.');
        // Length is checked after cleaning, like `name`.
        $this->patchJson('/api/v1/me', ['nickname' => '<i>'.str_repeat('a', 60).'</i>'])->assertOk();
        $this->patchJson('/api/v1/me', ['nickname' => ['Lan']])->assertStatus(422)
            ->assertJsonPath('errors.nickname.0', 'The nickname field must be a string.');
        $this->patchJson('/api/v1/me', ['nickname' => 123])->assertStatus(422)->assertJsonValidationErrors('nickname');
        $this->assertSame(str_repeat('a', 60), $user->fresh()->nickname);
    }

    public function test_email_change_requires_password_and_retriggers_verification(): void
    {
        Notification::fake();
        $user = $this->customer(['email' => 'old@example.test']);
        $this->actingAs($user);

        $this->patchJson('/api/v1/me', ['email' => 'new@example.test'])->assertStatus(422)->assertJsonValidationErrors('current_password');
        $this->patchJson('/api/v1/me', ['email' => 'new@example.test', 'current_password' => 'WrongPassw0rd!'])->assertStatus(422)->assertJsonValidationErrors('current_password');
        $this->assertSame('old@example.test', $user->fresh()->email);

        $this->patchJson('/api/v1/me', ['email' => 'New@Example.test', 'current_password' => self::PASSWORD])
            ->assertOk()->assertJsonPath('data.email', 'new@example.test')->assertJsonPath('data.email_verified', false);

        $this->assertNull($user->fresh()->email_verified_at);
        Notification::assertSentTo($user->fresh(), VerifyEmailNotification::class);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.email_changed']);
    }

    public function test_email_change_to_existing_email_is_rejected(): void
    {
        $this->customer(['email' => 'taken@example.test']);
        $user = $this->customer();
        $this->actingAs($user)->patchJson('/api/v1/me', ['email' => 'taken@example.test', 'current_password' => self::PASSWORD])
            ->assertStatus(422)->assertJsonValidationErrors('email');
    }

    public function test_password_change(): void
    {
        $user = $this->customer();
        $this->actingAs($user);

        $this->putJson('/api/v1/me/password', ['current_password' => 'WrongPassw0rd!', 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'])
            ->assertStatus(422)->assertJsonValidationErrors('current_password');
        $this->putJson('/api/v1/me/password', ['current_password' => self::PASSWORD, 'password' => self::PASSWORD, 'password_confirmation' => self::PASSWORD])
            ->assertStatus(422)->assertJsonValidationErrors('password');
        $this->putJson('/api/v1/me/password', ['current_password' => self::PASSWORD, 'password' => 'weak', 'password_confirmation' => 'weak'])
            ->assertStatus(422)->assertJsonValidationErrors('password');

        $this->patchJson('/api/v1/me/password', ['current_password' => self::PASSWORD, 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'])->assertOk();
        $this->assertTrue(Hash::check('NewStr0ngPass!', $user->fresh()->password));
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.password_changed', 'actor_id' => $user->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.password_change_failed', 'actor_id' => $user->id]);
        $this->assertStringNotContainsString('NewStr0ng', json_encode(AuditLog::all()->toArray()));
    }

    public function test_password_change_is_throttled(): void
    {
        $this->actingAs($this->customer());
        $body = ['current_password' => 'WrongPassw0rd!', 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'];
        for ($i = 0; $i < 5; $i++) {
            $this->putJson('/api/v1/me/password', $body)->assertStatus(422);
        }
        $this->assertEnvelope($this->putJson('/api/v1/me/password', $body), 429, 'rate_limited');
    }

    private function insertSession(string $id, int $userId, ?int $at = null): void
    {
        DB::table('sessions')->insert(['id' => $id, 'user_id' => $userId, 'ip_address' => '10.0.0.1', 'user_agent' => 'UA', 'payload' => '', 'last_activity' => $at ?? time()]);
    }

    public function test_password_change_revokes_other_sessions_only(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->customer();
        $other = $this->customer();
        $current = Str::random(40);
        $this->insertSession($current, $user->id);
        $this->insertSession(Str::random(40), $user->id);
        $this->insertSession($otherSid = Str::random(40), $other->id);

        $this->actingAs($user)->withCredentials()->withCookie(config('session.cookie'), $current)
            ->putJson('/api/v1/me/password', ['current_password' => self::PASSWORD, 'password' => 'NewStr0ngPass!', 'password_confirmation' => 'NewStr0ngPass!'])
            ->assertOk();

        $this->assertSame(1, DB::table('sessions')->where('user_id', $user->id)->count());
        $this->assertDatabaseHas('sessions', ['id' => $otherSid]);
    }

    public function test_sessions_list_flags_current_and_never_exposes_raw_ids_or_other_users(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->customer();
        $other = $this->customer();
        $current = Str::random(40);
        $this->insertSession($current, $user->id, time());
        $this->insertSession($second = Str::random(40), $user->id, time() - 100);
        $this->insertSession($foreign = Str::random(40), $other->id);

        $r = $this->actingAs($user)->withCredentials()->withCookie(config('session.cookie'), $current)->getJson('/api/v1/me/sessions')->assertOk();

        $rows = $r->json('data');
        $this->assertCount(2, $rows);
        $this->assertCount(1, array_filter($rows, fn ($s) => $s['current']));
        $this->assertEqualsCanonicalizing(['id', 'current', 'ip_address', 'user_agent', 'last_active_at'], array_keys($rows[0]));
        foreach ([$current, $second, $foreign] as $raw) {
            $this->assertStringNotContainsString($raw, $r->getContent());
        }
        $this->assertStringNotContainsString(UserSessions::opaque($foreign), $r->getContent());
    }

    public function test_revoke_one_session_and_idor_protection(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->customer();
        $other = $this->customer();
        $current = Str::random(40);
        $this->insertSession($current, $user->id);
        $this->insertSession($second = Str::random(40), $user->id);
        $this->insertSession($foreign = Str::random(40), $other->id);
        $this->actingAs($user)->withCredentials()->withCookie(config('session.cookie'), $current);

        // Another user's session cannot be revoked (404, row untouched).
        $this->deleteJson('/api/v1/me/sessions/'.UserSessions::opaque($foreign))->assertNotFound();
        $this->assertDatabaseHas('sessions', ['id' => $foreign]);
        // Raw ids are not accepted.
        $this->deleteJson('/api/v1/me/sessions/'.$second)->assertNotFound();
        $this->assertDatabaseHas('sessions', ['id' => $second]);
        // The current session cannot be revoked through this endpoint.
        $this->deleteJson('/api/v1/me/sessions/'.UserSessions::opaque($current))->assertStatus(422);

        $user->forceFill(['remember_token' => $token = Str::random(60)])->saveQuietly();
        $this->deleteJson('/api/v1/me/sessions/'.UserSessions::opaque($second))->assertNoContent();
        $this->assertDatabaseMissing('sessions', ['id' => $second]);
        // The revoked device's "remember me" cookie must not sign it back in.
        $this->assertNotSame($token, $user->fresh()->remember_token);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.session_revoked']);
    }

    public function test_revoke_all_other_sessions(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->customer();
        $other = $this->customer();
        $current = Str::random(40);
        $this->insertSession($current, $user->id);
        $this->insertSession(Str::random(40), $user->id);
        $this->insertSession(Str::random(40), $user->id);
        $this->insertSession($foreign = Str::random(40), $other->id);
        $user->forceFill(['remember_token' => $token = Str::random(60)])->saveQuietly();

        $this->actingAs($user)->withCredentials()->withCookie(config('session.cookie'), $current)
            ->deleteJson('/api/v1/me/sessions')->assertOk()->assertJsonPath('data.revoked', 2);

        $this->assertNotSame($token, $user->fresh()->remember_token);
        $this->assertDatabaseHas('sessions', ['id' => $current]);
        $this->assertDatabaseHas('sessions', ['id' => $foreign]);
        $this->assertSame(1, DB::table('sessions')->where('user_id', $user->id)->count());
    }

    public function test_sessions_endpoints_require_auth(): void
    {
        $this->getJson('/api/v1/me/sessions')->assertStatus(401);
        $this->deleteJson('/api/v1/me/sessions')->assertStatus(401);
        $this->deleteJson('/api/v1/me/sessions/'.str_repeat('a', 64))->assertStatus(401);
    }
}
