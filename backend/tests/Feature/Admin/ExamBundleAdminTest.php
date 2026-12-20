<?php

namespace Tests\Feature\Admin;

use App\Enums\BundleStatus;
use App\Enums\ExamMode;
use App\Enums\PublicationStatus;
use App\Enums\Skill;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\ExamBundleItem;
use App\Models\ExamSet;
use App\Models\User;
use Illuminate\Support\Carbon;

/** Admin authoring of exam bundles (ADR-023): CRUD, publish rules, soft remove / re-add, reorder, grants, picker. */
class ExamBundleAdminTest extends AdminTestCase
{
    private function published(array $attrs = []): ExamSet
    {
        return ExamSet::factory()->create($attrs + ['status' => PublicationStatus::PUBLISHED]);
    }

    private function body(array $over = []): array
    {
        return $over + ['title_en' => 'Reading Part 1 pack', 'price_amount' => 199000, 'currency' => 'VND', 'validity_days' => 30];
    }

    public function test_requires_authentication_and_admin_role(): void
    {
        $this->getJson('/api/v1/admin/exam-bundles')->assertUnauthorized();
        $this->actingAs(User::factory()->create())->postJson('/api/v1/admin/exam-bundles', $this->body())->assertForbidden();
    }

    public function test_create_show_list_and_update_without_touching_grants(): void
    {
        $a = $this->published();
        $res = $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body(['exam_set_ids' => [$a->public_id]]))->assertCreated();
        $res->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.title_vi', 'Reading Part 1 pack')
            ->assertJsonPath('data.counts.total', 1)->assertJsonPath('data.counts.reading', 1)->assertJsonPath('data.counts.part_tests', 1)
            ->assertJsonPath('data.is_trial', false)->assertJsonPath('data.items.0.exam_set_id', $a->public_id);
        $id = $res->json('data.id');
        $bundle = ExamBundle::where('public_id', $id)->first();
        $this->audit('bundle.created', $bundle->id);

        $user = User::factory()->create();
        $grant = ExamBundleGrant::factory()->create(['user_id' => $user->id, 'exam_bundle_id' => $bundle->id]);
        $expires = $grant->expires_at->toIso8601String();

        $this->asAdmin()->patchJson("/api/v1/admin/exam-bundles/$id", ['price_amount' => 0, 'validity_days' => 5, 'title_en' => 'Renamed'])
            ->assertOk()->assertJsonPath('data.is_trial', true)->assertJsonPath('data.validity_days', 5)->assertJsonPath('data.learners_active', 1);
        $this->assertSame($expires, $grant->fresh()->expires_at->toIso8601String(), 'existing grant keeps its own dates');

        $this->asAdmin()->getJson('/api/v1/admin/exam-bundles?status=DRAFT&q=Renamed')->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.id', $id)->assertJsonMissingPath('data.0.items');
        $this->asAdmin()->getJson('/api/v1/admin/exam-bundles?status=PUBLISHED')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_validation(): void
    {
        $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', ['title_en' => 'x'])->assertStatus(422)
            ->assertJsonValidationErrors(['title_en', 'price_amount', 'currency', 'validity_days']);
        $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body(['validity_days' => 0, 'price_amount' => -1, 'currency' => 'EUR', 'status' => 'PUBLISHED']))
            ->assertStatus(422)->assertJsonValidationErrors(['validity_days', 'price_amount', 'currency', 'status']);
    }

    public function test_publish_rules_and_archive(): void
    {
        $id = $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body())->json('data.id');

        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/publish")->assertStatus(409)
            ->assertJsonPath('reason', 'bundle_not_publishable')->assertJsonPath('issues.0', 'at_least_one_test_required');
        $this->asAdmin()->patchJson("/api/v1/admin/exam-bundles/$id", ['status' => 'PUBLISHED'])->assertStatus(409);

        $set = $this->published();
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$set->public_id]])->assertOk();
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/publish")->assertOk()->assertJsonPath('data.status', 'PUBLISHED');
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/publish")->assertOk(); // idempotent

        $this->asAdmin()->deleteJson("/api/v1/admin/exam-bundles/$id/items/{$set->public_id}")->assertStatus(409)->assertJsonPath('reason', 'bundle_needs_items');

        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/archive")->assertOk()->assertJsonPath('data.status', 'ARCHIVED');
        $this->assertSame(BundleStatus::ARCHIVED, ExamBundle::where('public_id', $id)->first()->status);
    }

    public function test_items_add_validates_sets_and_soft_remove_readd_reactivates_same_row(): void
    {
        $id = $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body())->json('data.id');
        $bundle = ExamBundle::where('public_id', $id)->first();
        $full = $this->published(['kind' => ExamMode::SKILL_TEST, 'skill' => Skill::LISTENING]);
        $part = $this->published();
        $draft = ExamSet::factory()->create();

        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$part->public_id, $draft->public_id, str_repeat('Z', 26)]])
            ->assertStatus(422)->assertJsonValidationErrors(['exam_set_ids.1', 'exam_set_ids.2']);
        $this->assertSame(0, ExamBundleItem::count(), 'nothing added when any set is invalid');

        $res = $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$part->public_id, $full->public_id]])->assertOk();
        $res->assertJsonPath('data.counts.total', 2)->assertJsonPath('data.counts.part_tests', 1)->assertJsonPath('data.counts.full_tests', 1)
            ->assertJsonPath('data.counts.listening', 1)->assertJsonPath('data.counts.reading', 1);
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$part->public_id]])->assertOk(); // no-op
        $this->assertSame(2, ExamBundleItem::count());

        $item = ExamBundleItem::where('exam_set_id', $part->id)->first();
        $item->forceFill(['added_at' => now()->subDays(3)])->save();
        $this->asAdmin()->deleteJson("/api/v1/admin/exam-bundles/$id/items/{$part->public_id}")->assertOk()
            ->assertJsonPath('data.counts.total', 1)->assertJsonPath('data.removed_count', 1);
        $this->asAdmin()->deleteJson("/api/v1/admin/exam-bundles/$id/items/{$part->public_id}")->assertOk(); // idempotent
        $this->assertNotNull($item->fresh()->removed_at);

        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$part->public_id]])->assertOk()->assertJsonPath('data.counts.total', 2);
        $this->assertSame(2, ExamBundleItem::count(), 'same row reactivated, no duplicate');
        $this->assertNull($item->fresh()->removed_at);
        $this->assertTrue($item->fresh()->added_at->lt(now()->subDay()), 'original added_at kept');
        $this->audit('bundle.items_changed', $bundle->id);

        $this->asAdmin()->deleteJson("/api/v1/admin/exam-bundles/$id/items/".$this->published()->public_id)->assertNotFound();
    }

    public function test_reorder(): void
    {
        $id = $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body())->json('data.id');
        [$a, $b, $c] = [$this->published(), $this->published(), $this->published()];
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$a->public_id, $b->public_id, $c->public_id]])->assertOk();

        $res = $this->asAdmin()->putJson("/api/v1/admin/exam-bundles/$id/items/order", ['exam_set_ids' => [$c->public_id, $a->public_id]])->assertOk();
        $this->assertSame([$c->public_id, $a->public_id, $b->public_id], array_column($res->json('data.items'), 'exam_set_id'));

        $outsider = $this->published();
        $this->asAdmin()->putJson("/api/v1/admin/exam-bundles/$id/items/order", ['exam_set_ids' => [$outsider->public_id]])->assertStatus(422);
    }

    public function test_picker_filters_and_in_bundle_flag(): void
    {
        $id = $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body())->json('data.id');
        $in = $this->published(['title' => 'Alpha reading']);
        $out = $this->published(['title' => 'Beta listening', 'skill' => Skill::LISTENING, 'kind' => ExamMode::SKILL_TEST, 'sale_only' => true]);
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/items", ['exam_set_ids' => [$in->public_id]])->assertOk();

        $res = $this->asAdmin()->getJson("/api/v1/admin/exam-sets?bundle_id=$id&status=PUBLISHED")->assertOk();
        $flags = collect($res->json('data'))->pluck('in_bundle', 'id');
        $this->assertTrue($flags[$in->public_id]);
        $this->assertFalse($flags[$out->public_id]);

        $this->asAdmin()->getJson("/api/v1/admin/exam-sets?bundle_id=$id&in_bundle=0")->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $out->public_id);
        $this->asAdmin()->getJson('/api/v1/admin/exam-sets?skill=LISTENING&kind=SKILL_TEST&sale_only=1&q=Beta')->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.sale_only', true);
    }

    public function test_sale_only_can_be_toggled_on_a_published_set(): void
    {
        $set = $this->published();
        $this->asAdmin()->patchJson("/api/v1/admin/exam-sets/{$set->public_id}", ['sale_only' => true])->assertOk()->assertJsonPath('data.sale_only', true);
        $this->assertTrue($set->fresh()->sale_only);
    }

    public function test_grant_by_email_and_id_revoke_and_list(): void
    {
        $id = $this->asAdmin()->postJson('/api/v1/admin/exam-bundles', $this->body(['validity_days' => 10]))->json('data.id');
        $user = User::factory()->create();

        $res = $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/grants", ['email' => $user->email])->assertCreated();
        $res->assertJsonPath('data.source', 'ADMIN')->assertJsonPath('data.status', 'ACTIVE')->assertJsonPath('data.user.id', $user->id);
        $this->assertEqualsWithDelta(now()->addDays(10)->getTimestamp(), Carbon::parse($res->json('data.expires_at'))->getTimestamp(), 5);
        $grantId = $res->json('data.id');

        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/grants", ['user_id' => $user->id])->assertStatus(409)->assertJsonPath('reason', 'bundle_already_owned');
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/grants", ['email' => 'nobody@example.test'])->assertStatus(422);
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/grants", ['email' => $user->email, 'user_id' => $user->id])->assertStatus(422);

        $this->asAdmin()->postJson("/api/v1/admin/exam-bundle-grants/$grantId/revoke")->assertOk()->assertJsonPath('data.status', 'REVOKED');
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundle-grants/$grantId/revoke")->assertOk();
        $this->audit('bundle.grant_revoked');

        $custom = now()->addDays(90)->toIso8601String();
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/grants", ['user_id' => $user->id, 'expires_at' => $custom])->assertCreated();
        $this->asAdmin()->postJson("/api/v1/admin/exam-bundles/$id/grants", ['user_id' => User::factory()->create()->id, 'expires_at' => now()->subDay()->toIso8601String()])->assertStatus(422);

        $this->asAdmin()->getJson("/api/v1/admin/exam-bundles/$id/grants")->assertOk()->assertJsonPath('meta.total', 2);
        $this->asAdmin()->getJson("/api/v1/admin/exam-bundles/$id/grants?status=REVOKED")->assertOk()->assertJsonPath('meta.total', 1);
        $this->asAdmin()->getJson("/api/v1/admin/exam-bundles/$id/grants?status=ACTIVE")->assertOk()->assertJsonPath('meta.total', 1);
    }
}
