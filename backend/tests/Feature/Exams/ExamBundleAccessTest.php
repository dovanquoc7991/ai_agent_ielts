<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Enums\PlanTier;
use App\Models\ExamAttempt;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\ExamBundleItem;
use App\Models\User;
use App\Services\Bundles\BundleAccessService;
use App\Services\Entitlements\PlanService;

/** Student bundles API, the grant access rule, start gating order and quota bypass (ADR-023). */
class ExamBundleAccessTest extends AttemptTestCase
{
    private function bundleWith(?array $sets = null, array $attrs = []): ExamBundle
    {
        $bundle = ExamBundle::factory()->published()->create($attrs);
        foreach ($sets ?? [$this->set] as $i => $set) {
            ExamBundleItem::factory()->create(['exam_bundle_id' => $bundle->id, 'exam_set_id' => $set->id, 'position' => $i, 'added_at' => now()->subDays(10)]);
        }

        return $bundle;
    }

    private function grantTo(User $user, ExamBundle $bundle, array $attrs = []): ExamBundleGrant
    {
        return ExamBundleGrant::factory()->create($attrs + ['user_id' => $user->id, 'exam_bundle_id' => $bundle->id]);
    }

    // ---- shop -------------------------------------------------------------------------------------------------

    public function test_list_and_detail_show_published_bundles_only(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $bundle = $this->bundleWith(null, ['slug' => 'pack-a', 'price_amount' => 1000]);
        ExamBundle::factory()->create(['slug' => 'draft-pack']);
        $user = User::factory()->create();

        $res = $this->actingAs($user)->getJson('/api/v1/bundles')->assertOk();
        $res->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'pack-a')->assertJsonPath('data.0.tests_count', 1)
            ->assertJsonPath('data.0.counts.listening', 1)->assertJsonPath('data.0.counts.part_tests', 1)
            ->assertJsonPath('data.0.owned', false)->assertJsonPath('data.0.can_claim_trial', false)
            ->assertJsonPath('data.0.sample_titles.0', 'Listening test')->assertJsonPath('data.0.title_vi', $bundle->title_vi);

        $detail = $this->actingAs($user)->getJson('/api/v1/bundles/pack-a')->assertOk();
        $detail->assertJsonPath('data.items.0.slug', $this->set->slug)->assertJsonPath('data.items.0.part_number', 1)->assertJsonPath('data.items.0.kind', 'PART_TEST');
        $this->actingAs($user)->getJson('/api/v1/bundles/draft-pack')->assertNotFound();
    }

    public function test_trial_claim_once_ever_and_already_owned(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->bundleWith(null, ['slug' => 'free-pack', 'price_amount' => 0, 'validity_days' => 7]);
        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/v1/bundles/free-pack')->assertJsonPath('data.can_claim_trial', true)->assertJsonPath('data.is_trial', true);
        $res = $this->actingAs($user)->postJson('/api/v1/bundles/free-pack/claim')->assertCreated();
        $res->assertJsonPath('data.source', 'TRIAL')->assertJsonPath('data.status', 'ACTIVE')->assertJsonPath('data.tests_count', 1)->assertJsonPath('data.bundle.slug', 'free-pack');
        $this->assertSame(1, ExamBundleGrant::count());

        $this->actingAs($user)->postJson('/api/v1/bundles/free-pack/claim')->assertStatus(409)->assertJsonPath('reason', 'bundle_already_owned');
        $this->actingAs($user)->getJson('/api/v1/bundles/free-pack')->assertJsonPath('data.owned', true)->assertJsonPath('data.can_claim_trial', false)->assertJsonPath('data.expires_at', ExamBundleGrant::first()->expires_at->toIso8601String());

        ExamBundleGrant::first()->forceFill(['starts_at' => now()->subDays(9), 'expires_at' => now()->subDay()])->save();
        $this->actingAs($user)->postJson('/api/v1/bundles/free-pack/claim')->assertStatus(409)->assertJsonPath('reason', 'trial_already_claimed');
        $this->assertSame(1, ExamBundleGrant::count());

        $this->actingAs(User::factory()->create())->postJson('/api/v1/bundles/free-pack/claim')->assertCreated();
    }

    public function test_claim_of_draft_or_paid_bundle_is_refused(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        ExamBundle::factory()->trial()->create(['slug' => 'draft-free']);
        $this->bundleWith(null, ['slug' => 'paid-pack', 'price_amount' => 500]);
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/v1/bundles/draft-free/claim')->assertNotFound();
        $this->actingAs($user)->postJson('/api/v1/bundles/paid-pack/claim')->assertStatus(409)->assertJsonPath('reason', 'bundle_not_free');
        $this->assertSame(0, ExamBundleGrant::count());
    }

    public function test_paid_purchase_is_blocked_with_503(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->bundleWith(null, ['slug' => 'paid-pack', 'price_amount' => 500]);
        $this->bundleWith(null, ['slug' => 'free-pack', 'price_amount' => 0]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/v1/bundles/paid-pack/purchase')->assertStatus(503)->assertJsonPath('reason', 'payment_provider_unavailable');
        $this->actingAs($user)->postJson('/api/v1/bundles/free-pack/purchase')->assertStatus(409)->assertJsonPath('reason', 'bundle_is_free');
        $this->actingAs(User::factory()->unverified()->create())->postJson('/api/v1/bundles/paid-pack/purchase')->assertForbidden()->assertJsonPath('reason', 'email_verification_required');
        $this->assertSame(0, ExamBundleGrant::count());
    }

    public function test_me_bundles_lists_active_expired_and_revoked(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $a = $this->bundleWith();
        $b = $this->bundleWith();
        $c = $this->bundleWith();
        $this->grantTo($user, $a);
        $this->grantTo($user, $b, ['starts_at' => now()->subDays(40), 'expires_at' => now()->subDays(5)]);
        $this->grantTo($user, $c, ['revoked_at' => now()]);
        $this->grantTo(User::factory()->create(), $a);

        $res = $this->actingAs($user)->getJson('/api/v1/me/bundles')->assertOk();
        $this->assertSame(['REVOKED', 'EXPIRED', 'ACTIVE'], array_column($res->json('data'), 'status'));
        $res->assertJsonPath('data.2.tests_count', 1)->assertJsonPath('data.2.bundle.slug', $a->slug);
    }

    // ---- access rule ------------------------------------------------------------------------------------------

    public function test_soft_removed_item_rule_for_old_and_new_grants(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $bundle = $this->bundleWith();
        $item = ExamBundleItem::where('exam_bundle_id', $bundle->id)->first();
        $old = User::factory()->create();
        $new = User::factory()->create();
        $this->grantTo($old, $bundle, ['starts_at' => now()->subDays(5)]); // after added_at (10 days ago)
        $item->forceFill(['removed_at' => now()->subDay()])->save();
        $this->grantTo($new, $bundle, ['starts_at' => now()->subHour()]);
        $appended = User::factory()->create();
        $this->grantTo($appended, $bundle, ['starts_at' => now()->subDays(20)]); // before added_at: never had the set

        $svc = app(BundleAccessService::class);
        $this->assertNotNull($svc->grantFor($old, $this->set->id), 'removed later: old grant keeps the set');
        $this->assertNotNull($svc->grantFor($new, $this->set->id), 'bought after added_at while removed: kept (accepted edge)');
        $this->assertNull($svc->grantFor($appended, $this->set->id), 'added after the grant, then removed: lost');

        $item->forceFill(['removed_at' => null])->save();
        $this->assertNotNull($svc->grantFor($appended, $this->set->id), 'a set still in the list reaches every usable grant');
    }

    public function test_expired_revoked_and_future_grants_give_nothing(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $bundle = $this->bundleWith();
        $svc = app(BundleAccessService::class);
        foreach ([['expired'], ['revoked']] as [$state]) {
            $user = User::factory()->create();
            ExamBundleGrant::factory()->{$state}()->create(['user_id' => $user->id, 'exam_bundle_id' => $bundle->id]);
            $this->assertNull($svc->grantFor($user, $this->set->id));
        }
        $future = User::factory()->create();
        $this->grantTo($future, $bundle, ['starts_at' => now()->addDay(), 'expires_at' => now()->addDays(31)]);
        $this->assertNull($svc->grantFor($future, $this->set->id));
    }

    // ---- start gating -----------------------------------------------------------------------------------------

    public function test_grant_bypasses_exhausted_quota_and_is_not_counted(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create(); // FREE: 5 part tests per month
        ExamAttempt::factory()->count(5)->create([
            'user_id' => $user->id, 'exam_version_id' => $this->version->id, 'mode' => ExamMode::PART_TEST, 'status' => 'SUBMITTED',
            'started_at' => now()->subDays(2), 'counted_at' => now(),
        ]);
        $this->startAttempt($user, key: 'no-grant-key-1')->assertForbidden()->assertJsonPath('reason', 'quota_exceeded');

        $grant = $this->grantTo($user, $this->bundleWith());
        $id = $this->startAttempt($user, key: 'grant-key-0001')->assertCreated()->json('data.id');
        $this->assertSame($grant->id, $this->attemptModel($id)->bundle_grant_id);

        $this->putAnswers($user, $id, $this->allCorrect())->assertOk();
        $this->submitAttempt($user, $id)->assertOk();
        $this->assertNotNull($this->attemptModel($id)->counted_at);
        $this->actingAs($user)->getJson('/api/v1/me/plan')->assertJsonPath('data.quotas.PART_TEST.used', 5);

        // Grant gone: the quota (5 used) applies again, the bundle attempt did not add to it.
        $grant->forceFill(['revoked_at' => now()])->save();
        $this->startAttempt($user, key: 'after-revoke-1')->assertForbidden()->assertJsonPath('reason', 'quota_exceeded');
    }

    public function test_start_cap_still_applies_to_grant_starts(): void
    {
        config(['exam.attempt.start_limit' => 2]);
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grantTo($user, $this->bundleWith());
        ExamAttempt::factory()->count(2)->create([
            'user_id' => $user->id, 'exam_version_id' => $this->version->id, 'mode' => ExamMode::PART_TEST, 'status' => 'SUBMITTED', 'started_at' => now()->subHour(),
        ]);
        $this->startAttempt($user, key: 'cap-key-0001')->assertStatus(429)->assertJsonPath('reason', 'practice_start_limit');
    }

    public function test_sale_only_requires_a_grant_and_lists_bundles(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->set->forceFill(['sale_only' => true])->save();
        $bundle = $this->bundleWith(null, ['slug' => 'sale-pack']);
        $user = $this->student(); // PREMIUM does not unlock sale-only sets

        $this->startAttempt($user, key: 'locked-key-1')->assertForbidden()->assertJsonPath('code', 'forbidden')->assertJsonPath('reason', 'bundle_required')
            ->assertJsonPath('bundles.0.slug', 'sale-pack')->assertJsonPath('links.bundles', '/bundles');
        $this->assertSame(0, ExamAttempt::count());

        $item = $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data.0');
        $this->assertSame(['allowed' => false, 'reason' => 'bundle_required'], $item['access']);
        $this->assertTrue($item['sale_only']);
        $this->assertFalse($item['owned_via_bundle']);
        $this->assertSame('sale-pack', $item['bundle_required']['bundles'][0]['slug']);

        $this->grantTo($user, $bundle);
        $item = $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data.0');
        $this->assertSame(['allowed' => true, 'reason' => null], $item['access']);
        $this->assertTrue($item['owned_via_bundle']);
        $this->assertNull($item['bundle_required']);
        $this->actingAs($user)->getJson('/api/v1/exams/'.$this->set->slug)->assertOk()->assertJsonPath('data.owned_via_bundle', true);
        $this->startAttempt($user, key: 'unlocked-key-1')->assertCreated();
    }

    public function test_admin_passes_the_sale_only_gate(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->set->forceFill(['sale_only' => true])->save();
        $admin = User::factory()->admin()->create();
        $this->startAttempt($admin, key: 'admin-key-0001')->assertCreated();
        $this->actingAs($admin)->getJson('/api/v1/exams')->assertJsonPath('data.0.access.allowed', true);
    }

    public function test_gating_order_schedule_before_grant_and_bundle_required_before_quota(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $this->set->forceFill(['sale_only' => true, 'scheduled_start_at' => now()->addDay()])->save();
        $user = User::factory()->create();
        $this->startAttempt($user, key: 'order-key-0001')->assertForbidden()->assertJsonPath('reason', 'exam_not_open'); // schedule first

        $this->set->forceFill(['scheduled_start_at' => null])->save();
        ExamAttempt::factory()->count(5)->create([
            'user_id' => $user->id, 'exam_version_id' => $this->version->id, 'mode' => ExamMode::PART_TEST, 'status' => 'SUBMITTED',
            'started_at' => now()->subDays(2), 'counted_at' => now(),
        ]);
        $this->startAttempt($user, key: 'order-key-0002')->assertForbidden()->assertJsonPath('reason', 'bundle_required'); // before quota

        $this->grantTo($user, $this->bundleWith());
        $this->set->forceFill(['scheduled_start_at' => now()->addDay()])->save();
        $this->startAttempt($user, key: 'order-key-0003')->assertForbidden()->assertJsonPath('reason', 'exam_not_open'); // a grant does not open a closed schedule
    }

    public function test_price_and_duration_edits_do_not_change_existing_grants(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $bundle = $this->bundleWith(null, ['validity_days' => 30, 'price_amount' => 0]);
        $user = User::factory()->create();
        $this->grantTo($user, $bundle, ['source' => 'TRIAL', 'expires_at' => now()->addDays(30)]);
        $before = ExamBundleGrant::first()->expires_at->toIso8601String();

        $bundle->forceFill(['validity_days' => 1, 'price_amount' => 9900])->save();
        $this->assertSame($before, ExamBundleGrant::first()->fresh()->expires_at->toIso8601String());
        $this->startAttempt($user, key: 'edit-key-0001')->assertCreated();

        $other = User::factory()->create();
        $this->actingAs($other)->postJson('/api/v1/bundles/'.$bundle->slug.'/purchase')->assertStatus(503); // new price applies to new buyers
        $this->assertSame(PlanTier::FREE, app(PlanService::class)->tierFor($user));
    }
}
