<?php

namespace Tests\Feature\Auth;

use App\Enums\Gender;
use App\Enums\Role;
use App\Enums\UserStatus;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;

/** ADR-014: onboarding survey, profile fields, the `onboarded` gate and admin privacy. */
class OnboardingTest extends AuthTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-12-01 12:00:00'));
    }

    private function newCustomer(array $attrs = []): User
    {
        return User::factory()->notOnboarded()->create($attrs + ['password' => self::PASSWORD]);
    }

    private function payload(array $over = []): array
    {
        return $over + [
            'name' => 'Lan Nguyen',
            'date_of_birth' => '2004-05-17',
            'gender' => 'female',
            'avatar_emoji' => 'fox',
            'target_band' => 7,
            'exam_date' => '2027-03-15',
            'study_purpose' => 'study_abroad',
            'current_level' => 'band_5_6',
        ];
    }

    // --- POST /me/onboarding ---------------------------------------------------------------------------------------

    public function test_first_onboarding_saves_profile_sets_completion_and_audits_without_pii(): void
    {
        $user = $this->newCustomer();
        $this->actingAs($user)->getJson('/api/v1/me')->assertOk()->assertJsonPath('data.onboarding_completed', false);

        $r = $this->postJson('/api/v1/me/onboarding', $this->payload(['name' => ' <i>Lan</i> Nguyen ', 'role' => 'ADMIN']))
            ->assertOk()
            ->assertJsonPath('data.name', 'Lan Nguyen')
            ->assertJsonPath('data.avatar_emoji', 'fox')
            ->assertJsonPath('data.date_of_birth', '2004-05-17')
            ->assertJsonPath('data.gender', 'female')
            ->assertJsonPath('data.learning_goals.exam_date', '2027-03-15')
            ->assertJsonPath('data.learning_goals.study_purpose', 'study_abroad')
            ->assertJsonPath('data.learning_goals.current_level', 'band_5_6')
            ->assertJsonPath('data.onboarding_completed', true)
            ->assertJsonPath('data.role', 'CUSTOMER');
        // target_band is a JSON number, never a string (json_encode writes 7.0 as 7).
        $this->assertStringContainsString('"target_band":7,', $r->getContent());

        $fresh = $user->fresh();
        $this->assertTrue($fresh->isOnboarded());
        $this->assertSame(Gender::FEMALE, $fresh->gender);
        $this->assertSame(Role::CUSTOMER, $fresh->role);
        $this->assertTrue($fresh->onboarding_completed_at->equalTo(now()));

        $audit = AuditLog::where('action', 'user.onboarded')->where('subject_id', $user->id)->sole();
        $this->assertSame(['first' => true], $audit->after);
        $row = json_encode($audit->toArray());
        foreach (['2004-05-17', 'female', 'fox', 'study_abroad', 'band_5_6', '2027-03-15'] as $value) {
            $this->assertStringNotContainsString($value, $row);
        }
    }

    public function test_resubmitting_updates_values_and_keeps_the_completion_time(): void
    {
        $user = $this->newCustomer();
        $this->actingAs($user)->postJson('/api/v1/me/onboarding', $this->payload())->assertOk();
        $completedAt = $user->fresh()->onboarding_completed_at;

        $this->travel(2)->days();
        $this->postJson('/api/v1/me/onboarding', $this->payload(['target_band' => '6.5', 'gender' => null, 'exam_date' => null]))
            ->assertOk()
            ->assertJsonPath('data.learning_goals.target_band', 6.5)
            ->assertJsonPath('data.gender', null)
            ->assertJsonPath('data.learning_goals.exam_date', null);

        $this->assertTrue($user->fresh()->onboarding_completed_at->equalTo($completedAt));
        $this->assertSame([['first' => true], ['first' => false]],
            AuditLog::where('action', 'user.onboarded')->orderBy('id')->pluck('after')->all());
    }

    public function test_nickname_answer_is_stored_and_the_full_name_is_kept(): void
    {
        $user = $this->newCustomer(['name' => 'Nguyen Thi Lan']);
        $body = $this->payload(['nickname' => ' <b>Lan</b> ']);
        unset($body['name']);

        $this->actingAs($user)->postJson('/api/v1/me/onboarding', $body)->assertOk()
            ->assertJsonPath('data.nickname', 'Lan')
            ->assertJsonPath('data.name', 'Nguyen Thi Lan')
            ->assertJsonPath('data.onboarding_completed', true);
        $this->assertSame('Lan', $user->fresh()->nickname);
        $this->assertSame('Nguyen Thi Lan', $user->fresh()->name);

        // A null name next to a nickname is ignored: the full name is never cleared.
        $this->postJson('/api/v1/me/onboarding', [...$body, 'nickname' => 'Lanny', 'name' => null])->assertOk()
            ->assertJsonPath('data.nickname', 'Lanny')->assertJsonPath('data.name', 'Nguyen Thi Lan');
    }

    public function test_legacy_name_only_payload_keeps_the_old_behaviour(): void
    {
        $user = $this->newCustomer(['name' => 'Nguyen Thi Lan']);

        $this->actingAs($user)->postJson('/api/v1/me/onboarding', $this->payload(['name' => 'Lan']))->assertOk()
            ->assertJsonPath('data.name', 'Lan')
            ->assertJsonPath('data.nickname', null);
        $this->assertTrue($user->fresh()->isOnboarded());
    }

    public function test_nickname_or_name_is_required_and_nickname_is_validated(): void
    {
        $this->actingAs($this->newCustomer());
        $body = $this->payload();
        unset($body['name']);

        foreach ([[], ['nickname' => null], ['nickname' => ''], ['nickname' => '<b></b>']] as $extra) {
            $this->postJson('/api/v1/me/onboarding', [...$body, ...$extra])->assertStatus(422)
                ->assertJsonPath('errors.nickname.0', 'The nickname field is required when name is not present.')
                ->assertJsonValidationErrors('name');
        }
        $this->postJson('/api/v1/me/onboarding', [...$body, 'nickname' => str_repeat('a', 61)])->assertStatus(422)
            ->assertJsonPath('errors.nickname.0', 'The nickname field must not be greater than 60 characters.');
        $this->postJson('/api/v1/me/onboarding', [...$body, 'nickname' => ['Lan']])->assertStatus(422)
            ->assertJsonValidationErrors('nickname');
        // A legacy name keeps its own rules even when a nickname is sent.
        $this->postJson('/api/v1/me/onboarding', [...$body, 'nickname' => 'Lan', 'name' => 'A'])->assertStatus(422)
            ->assertJsonValidationErrors('name');
    }

    public function test_gender_and_exam_date_are_optional(): void
    {
        $body = $this->payload();
        unset($body['gender'], $body['exam_date']);
        $this->actingAs($this->newCustomer())->postJson('/api/v1/me/onboarding', $body)->assertOk()
            ->assertJsonPath('data.gender', null)->assertJsonPath('data.learning_goals.exam_date', null);
    }

    public function test_onboarding_accepts_a_preset_avatar_and_returns_its_id(): void
    {
        $body = $this->payload(['avatar_id' => 'portrait-03']);
        unset($body['avatar_emoji']);

        $this->actingAs($this->newCustomer())
            ->postJson('/api/v1/me/onboarding', $body)
            ->assertOk()
            ->assertJsonPath('data.avatar_id', 'portrait-03')
            ->assertJsonPath('data.avatar_emoji', null)
            ->assertJsonPath('data.avatar_image_url', null);
    }

    public function test_uploaded_avatar_is_sanitized_stored_privately_and_served_only_to_its_owner(): void
    {
        Storage::fake('local');
        $user = $this->newCustomer();
        $body = $this->payload();
        unset($body['avatar_emoji']);
        $body['avatar_image'] = UploadedFile::fake()->image('portrait.png', 64, 64);

        $this->actingAs($user)->post('/api/v1/me/onboarding', $body)
            ->assertOk()
            ->assertJsonPath('data.avatar_id', null)
            ->assertJsonPath('data.avatar_emoji', null)
            ->assertJsonPath('data.avatar_image_url', url('/api/v1/me/avatar'))
            ->assertDontSee('avatar_image_path');

        $path = $user->fresh()->avatar_image_path;
        $this->assertNotNull($path);
        $this->assertStringStartsWith("avatars/{$user->id}/", $path);
        Storage::disk('local')->assertExists($path);

        $this->get('/api/v1/me/avatar')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->post('/api/v1/me', [
            '_method' => 'PATCH',
            'avatar_image' => UploadedFile::fake()->image('replacement.png', 64, 64),
        ])->assertOk();
        $replacementPath = $user->fresh()->avatar_image_path;
        $this->assertNotSame($path, $replacementPath);
        $this->assertNotNull($replacementPath);
        Storage::disk('local')->assertMissing($path);
        Storage::disk('local')->assertExists($replacementPath);

        $other = $this->newCustomer();
        $this->actingAs($other)->getJson('/api/v1/me/avatar')->assertNotFound();
    }

    public function test_avatar_upload_rejects_non_images_and_images_below_minimum_dimensions(): void
    {
        Storage::fake('local');
        $user = $this->newCustomer();
        $body = $this->payload();
        unset($body['avatar_emoji']);

        foreach ([
            UploadedFile::fake()->create('not-an-image.txt', 10, 'text/plain'),
            UploadedFile::fake()->image('too-small.png', 32, 32),
        ] as $image) {
            $this->actingAs($user)->post('/api/v1/me/onboarding', [...$body, 'avatar_image' => $image])
                ->assertStatus(422)
                ->assertJsonValidationErrors('avatar_image');
        }

        $this->assertNull($user->fresh()->avatar_image_path);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public static function invalidFields(): array
    {
        return [
            'name missing' => ['name', null],
            'name too short' => ['name', 'A'],
            'name only tags' => ['name', '<b></b>'],
            'name too long' => ['name', str_repeat('a', 121)],
            'dob missing' => ['date_of_birth', null],
            'dob not a date' => ['date_of_birth', 'yesterday-ish'],
            'dob future' => ['date_of_birth', '2027-01-01'],
            'age 9 (turns 10 tomorrow)' => ['date_of_birth', '2016-12-02'],
            'age 101' => ['date_of_birth', '1925-12-01'],
            'gender unknown' => ['gender', 'robot'],
            'avatar missing' => ['avatar_emoji', null],
            'avatar not in list' => ['avatar_emoji', 'dragon'],
            'avatar raw emoji' => ['avatar_emoji', '🦊'],
            'band missing' => ['target_band', null],
            'band not numeric' => ['target_band', 'seven'],
            'band below 4' => ['target_band', 3.5],
            'band above 9' => ['target_band', 9.5],
            'band step 0.25' => ['target_band', 7.25],
            'band step 0.1' => ['target_band', '6.1'],
            'band exponent' => ['target_band', '7e0'],
            'band padded' => ['target_band', '07.0'],
            'band two decimals' => ['target_band', '7.50'],
            'exam date past' => ['exam_date', '2026-11-30'],
            'exam date over 3 years' => ['exam_date', '2029-12-02'],
            'purpose missing' => ['study_purpose', null],
            'purpose unknown' => ['study_purpose', 'fun'],
            'level missing' => ['current_level', null],
            'level unknown' => ['current_level', 'expert'],
        ];
    }

    #[DataProvider('invalidFields')]
    public function test_validation_rejects(string $field, mixed $value): void
    {
        $user = $this->newCustomer();
        $this->actingAs($user)->postJson('/api/v1/me/onboarding', $this->payload([$field => $value]))
            ->assertStatus(422)->assertJson(['code' => 'validation_failed'])->assertJsonValidationErrors($field);
        $this->assertFalse($user->fresh()->isOnboarded());
    }

    public static function validBoundaries(): array
    {
        return [
            'age exactly 10' => ['date_of_birth', '2016-12-01'],
            'age 100 (101 tomorrow)' => ['date_of_birth', '1925-12-02'],
            'band 4' => ['target_band', 4],
            'band 9.0 string' => ['target_band', '9.0'],
            'band 5.5' => ['target_band', 5.5],
            'exam today' => ['exam_date', '2026-12-01'],
            'exam in exactly 3 years' => ['exam_date', '2029-12-01'],
            'gender prefer not to say' => ['gender', 'prefer_not_to_say'],
        ];
    }

    #[DataProvider('validBoundaries')]
    public function test_validation_accepts_boundaries(string $field, mixed $value): void
    {
        $this->actingAs($this->newCustomer())->postJson('/api/v1/me/onboarding', $this->payload([$field => $value]))->assertOk();
    }

    public function test_every_configured_avatar_is_accepted(): void
    {
        $this->actingAs($this->newCustomer());
        foreach (config('onboarding.avatars') as $avatar) {
            $this->postJson('/api/v1/me/onboarding', $this->payload(['avatar_emoji' => $avatar]))
                ->assertOk()->assertJsonPath('data.avatar_emoji', $avatar);
        }
    }

    public function test_onboarding_requires_an_active_signed_in_user(): void
    {
        $this->assertEnvelope($this->postJson('/api/v1/me/onboarding', $this->payload()), 401, 'unauthenticated');

        $suspended = $this->newCustomer(['status' => UserStatus::SUSPENDED]);
        $this->assertEnvelope($this->actingAs($suspended)->postJson('/api/v1/me/onboarding', $this->payload()), 403, 'forbidden');
        $this->assertFalse($suspended->fresh()->isOnboarded());
    }

    // --- Gate ------------------------------------------------------------------------------------------------------

    public function test_not_onboarded_customer_is_gated_on_account_cart_and_checkout(): void
    {
        $this->actingAs($this->newCustomer());

        foreach ([
            $this->getJson('/api/v1/account/overview'),
            $this->getJson('/api/v1/account/orders'),
            $this->getJson('/api/v1/cart'),
            $this->postJson('/api/v1/cart/items', ['package_id' => 1, 'quantity' => 1]),
            $this->postJson('/api/v1/checkout', []),
            $this->postJson('/api/v1/payments/01JAAAAAAAAAAAAAAAAAAAAAAA/test-complete'),
        ] as $response) {
            $this->assertEnvelope($response, 403, 'onboarding_required');
            $response->assertJsonPath('message', 'Please complete your profile to continue.');
        }
    }

    public function test_open_routes_are_not_gated(): void
    {
        $this->actingAs($this->newCustomer());

        $this->getJson('/api/v1/me')->assertOk();
        $this->patchJson('/api/v1/me', ['name' => 'Still Fine'])->assertOk();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.onboarding_completed', false);
        $this->getJson('/api/v1/me/sessions')->assertOk();
        $this->getJson('/api/v1/packages')->assertOk();
        $this->postJson('/api/v1/me/onboarding', $this->payload())->assertOk();

        // Unlocked right after the survey.
        $this->getJson('/api/v1/account/overview')->assertOk();
        $this->getJson('/api/v1/cart')->assertOk();
    }

    public function test_onboarded_customer_and_admins_are_never_gated(): void
    {
        $this->actingAs($this->customer())->getJson('/api/v1/account/overview')->assertOk();

        $admin = User::factory()->admin()->notOnboarded()->create();
        $this->actingAs($admin)->getJson('/api/v1/account/overview')->assertOk();
        $this->getJson('/api/v1/cart')->assertOk();
        $this->getJson('/api/v1/me')->assertOk()->assertJsonPath('data.onboarding_completed', true);
    }

    // --- New accounts start not onboarded --------------------------------------------------------------------------

    public function test_register_creates_a_not_onboarded_account(): void
    {
        $this->postJson('/api/v1/auth/register', [
            'name' => 'New Learner', 'email' => 'new@example.test',
            'password' => self::PASSWORD, 'password_confirmation' => self::PASSWORD,
            'onboarding_completed_at' => '2026-01-01 00:00:00', 'avatar_emoji' => 'fox',
        ])->assertCreated()->assertJsonPath('data.onboarding_completed', false)->assertJsonPath('data.avatar_emoji', null);

        $user = User::where('email', 'new@example.test')->sole();
        $this->assertNull($user->onboarding_completed_at);
        $this->assertNull($user->avatar_emoji);
        $this->assertEnvelope($this->getJson('/api/v1/account/overview'), 403, 'onboarding_required');
    }

    // --- PATCH /me profile fields ----------------------------------------------------------------------------------

    public function test_patch_me_edits_profile_fields(): void
    {
        $user = $this->customer();
        $this->actingAs($user)->patchJson('/api/v1/me', [
            'avatar_emoji' => 'owl', 'target_band' => 8.5, 'current_level' => 'band_7_plus',
            'gender' => null, 'exam_date' => null, 'onboarding_completed_at' => null,
        ])->assertOk()
            ->assertJsonPath('data.avatar_emoji', 'owl')
            ->assertJsonPath('data.learning_goals.target_band', 8.5)
            ->assertJsonPath('data.learning_goals.current_level', 'band_7_plus')
            ->assertJsonPath('data.gender', null)
            ->assertJsonPath('data.learning_goals.exam_date', null)
            ->assertJsonPath('data.onboarding_completed', true);

        $this->assertTrue($user->fresh()->isOnboarded());
    }

    public function test_patch_me_validates_profile_fields_with_the_onboarding_rules(): void
    {
        $this->actingAs($this->customer());
        $this->patchJson('/api/v1/me', ['target_band' => 7.3])->assertStatus(422)->assertJsonValidationErrors('target_band');
        $this->patchJson('/api/v1/me', ['avatar_emoji' => 'dragon'])->assertStatus(422)->assertJsonValidationErrors('avatar_emoji');
        $this->patchJson('/api/v1/me', ['date_of_birth' => '2020-01-01'])->assertStatus(422)->assertJsonValidationErrors('date_of_birth');
        $this->patchJson('/api/v1/me', ['exam_date' => '2030-01-01'])->assertStatus(422)->assertJsonValidationErrors('exam_date');
        $this->patchJson('/api/v1/me', ['study_purpose' => 'fun'])->assertStatus(422)->assertJsonValidationErrors('study_purpose');
    }

    public function test_required_profile_fields_cannot_be_cleared_once_onboarded(): void
    {
        $user = $this->customer();
        $this->actingAs($user);
        foreach (['date_of_birth', 'avatar_emoji', 'target_band', 'study_purpose', 'current_level'] as $field) {
            $this->patchJson('/api/v1/me', [$field => null])->assertStatus(422)->assertJsonValidationErrors($field);
        }
        $this->assertNotNull($user->fresh()->avatar_emoji);
    }

    public function test_patch_me_before_onboarding_does_not_complete_it(): void
    {
        $user = $this->newCustomer();
        $this->actingAs($user)->patchJson('/api/v1/me', ['avatar_emoji' => 'cat', 'target_band' => null])
            ->assertOk()->assertJsonPath('data.onboarding_completed', false)->assertJsonPath('data.avatar_emoji', 'cat');
        $this->assertFalse($user->fresh()->isOnboarded());
    }

    // --- Admin privacy ---------------------------------------------------------------------------------------------

    public function test_admin_user_detail_shows_goals_but_never_date_of_birth_or_gender(): void
    {
        $customer = $this->customer(['date_of_birth' => '2001-02-03', 'gender' => 'male', 'avatar_emoji' => 'panda', 'target_band' => '6.5']);
        $admin = User::factory()->admin()->create();

        $r = $this->actingAs($admin)->getJson('/api/v1/admin/users/'.$customer->id)->assertOk()
            ->assertJsonPath('data.avatar_emoji', 'panda')
            ->assertJsonPath('data.learning_goals.target_band', 6.5)
            ->assertJsonPath('data.onboarding_completed', true);
        $this->assertArrayNotHasKey('date_of_birth', $r->json('data'));
        $this->assertArrayNotHasKey('gender', $r->json('data'));
        $this->assertStringNotContainsString('2001-02-03', $r->getContent());

        $list = $this->getJson('/api/v1/admin/users')->assertOk();
        $this->assertStringNotContainsString('2001-02-03', $list->getContent());
        $this->assertStringNotContainsString('"gender"', $list->getContent());
    }
}
