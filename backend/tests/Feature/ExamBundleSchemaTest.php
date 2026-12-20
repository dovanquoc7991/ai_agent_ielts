<?php

namespace Tests\Feature;

use App\Enums\BundleStatus;
use App\Enums\GrantSource;
use App\Models\ExamAttempt;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\ExamBundleItem;
use App\Models\ExamSet;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** Sellable exam bundles: columns, constraints, enums, grant scope and the item soft-removal rule. */
class ExamBundleSchemaTest extends TestCase
{
    use RefreshDatabase;

    private function fk(string $table, string $column): array
    {
        return collect(Schema::getForeignKeys($table))->firstWhere('columns', [$column]);
    }

    private function hasIndex(string $table, array $columns, bool $unique = false): bool
    {
        return collect(Schema::getIndexes($table))->contains(fn ($i) => $i['columns'] === $columns && (! $unique || $i['unique']));
    }

    public function test_columns_and_enums_as_strings(): void
    {
        $this->assertTrue(Schema::hasColumns('exam_bundles', ['public_id', 'slug', 'title_en', 'title_vi', 'description_en', 'description_vi',
            'thumbnail_path', 'price_amount', 'currency', 'validity_days', 'status', 'position', 'created_at', 'updated_at']));
        $this->assertTrue(Schema::hasColumns('exam_bundle_items', ['exam_bundle_id', 'exam_set_id', 'position', 'added_at', 'removed_at']));
        $this->assertTrue(Schema::hasColumns('exam_bundle_grants', ['user_id', 'exam_bundle_id', 'source', 'payment_transaction_id', 'starts_at', 'expires_at', 'revoked_at', 'created_at', 'updated_at']));
        $this->assertTrue(Schema::hasColumn('exam_sets', 'sale_only'));
        $this->assertTrue(Schema::hasColumn('exam_attempts', 'bundle_grant_id'));
        $this->assertTrue(Schema::hasColumn('payment_transactions', 'exam_bundle_id'));

        $this->assertSame(['DRAFT', 'PUBLISHED', 'ARCHIVED'], array_column(BundleStatus::cases(), 'value'));
        $this->assertSame(['PURCHASE', 'TRIAL', 'ADMIN'], array_column(GrantSource::cases(), 'value'));
        $this->assertSame('varchar', Schema::getColumnType('exam_bundles', 'status'));
        $this->assertSame('varchar', Schema::getColumnType('exam_bundle_grants', 'source'));

        $cols = collect(Schema::getColumns('exam_bundles'))->keyBy('name');
        $this->assertFalse($cols['validity_days']['nullable'], 'validity_days is required');
        $this->assertFalse($cols['price_amount']['nullable']);
        $this->assertFalse(collect(Schema::getColumns('exam_bundle_grants'))->keyBy('name')['expires_at']['nullable']);
        $this->assertFalse(collect(Schema::getColumns('exam_sets'))->keyBy('name')['sale_only']['nullable']);
    }

    public function test_defaults_and_ulid(): void
    {
        $bundle = ExamBundle::factory()->create();
        $this->assertSame(26, strlen($bundle->public_id));
        $this->assertSame(BundleStatus::DRAFT, $bundle->fresh()->status);
        $this->assertFalse((bool) ExamSet::factory()->create()->fresh()->sale_only);
        $this->assertTrue(ExamBundle::factory()->trial()->make()->isTrial());
    }

    public function test_payment_transactions_plan_is_nullable_and_bundle_fk_restricts(): void
    {
        $plan = collect(Schema::getColumns('payment_transactions'))->keyBy('name')['subscription_plan_id'];
        $this->assertTrue($plan['nullable']);
        $this->assertSame('subscription_plans', $this->fk('payment_transactions', 'subscription_plan_id')['foreign_table']);
        $this->assertSame('restrict', $this->fk('payment_transactions', 'subscription_plan_id')['on_delete']);
        $this->assertSame('exam_bundles', $this->fk('payment_transactions', 'exam_bundle_id')['foreign_table']);
        $this->assertSame('restrict', $this->fk('payment_transactions', 'exam_bundle_id')['on_delete']);
    }

    public function test_foreign_keys_and_indexes(): void
    {
        $this->assertSame('restrict', $this->fk('exam_bundle_items', 'exam_bundle_id')['on_delete']);
        $this->assertSame('restrict', $this->fk('exam_bundle_items', 'exam_set_id')['on_delete']);
        $this->assertSame('restrict', $this->fk('exam_bundle_grants', 'exam_bundle_id')['on_delete']);
        $this->assertSame('exam_bundle_grants', $this->fk('exam_attempts', 'bundle_grant_id')['foreign_table']);

        $this->assertTrue($this->hasIndex('exam_bundles', ['slug'], true));
        $this->assertTrue($this->hasIndex('exam_bundles', ['public_id'], true));
        $this->assertTrue($this->hasIndex('exam_bundle_items', ['exam_bundle_id', 'exam_set_id'], true));
        $this->assertTrue($this->hasIndex('exam_bundle_grants', ['user_id', 'exam_bundle_id', 'expires_at']));
        $this->assertTrue($this->hasIndex('exam_bundle_grants', ['expires_at']));
        $this->assertTrue($this->hasIndex('exam_bundle_grants', ['payment_transaction_id'], true));
    }

    public function test_unique_slug_and_unique_item(): void
    {
        $bundle = ExamBundle::factory()->create();
        $set = ExamSet::factory()->create();
        ExamBundleItem::factory()->create(['exam_bundle_id' => $bundle->id, 'exam_set_id' => $set->id]);

        try {
            ExamBundleItem::factory()->create(['exam_bundle_id' => $bundle->id, 'exam_set_id' => $set->id]);
            $this->fail('unique(bundle, set) not enforced');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }

        $this->expectException(QueryException::class);
        ExamBundle::factory()->create(['slug' => $bundle->slug]);
    }

    public function test_restrict_deletes(): void
    {
        $item = ExamBundleItem::factory()->create();

        try {
            $item->examSet->forceDelete();
            $this->fail('exam set in a bundle must not be deletable');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }
        try {
            $item->bundle->delete();
            $this->fail('bundle with items must not be deletable');
        } catch (QueryException) {
            $this->addToAssertionCount(1);
        }

        $grant = ExamBundleGrant::factory()->create();
        $this->expectException(QueryException::class);
        $grant->bundle->delete();
    }

    public function test_active_scope(): void
    {
        $bundle = ExamBundle::factory()->create();
        $ok = ExamBundleGrant::factory()->create(['exam_bundle_id' => $bundle->id]);
        ExamBundleGrant::factory()->expired()->create(['exam_bundle_id' => $bundle->id]);
        ExamBundleGrant::factory()->revoked()->create(['exam_bundle_id' => $bundle->id]);
        ExamBundleGrant::factory()->create(['exam_bundle_id' => $bundle->id, 'starts_at' => now()->addDay(), 'expires_at' => now()->addDays(5)]);

        $this->assertSame([$ok->id], ExamBundleGrant::active()->pluck('id')->all());
        $this->assertSame(GrantSource::ADMIN, $ok->fresh()->source);
    }

    public function test_item_soft_removal_keeps_row_and_readd_reuses_it(): void
    {
        $item = ExamBundleItem::factory()->create();
        $bundle = $item->bundle;
        $this->assertCount(1, $bundle->currentItems);

        $item->update(['removed_at' => now()]);
        $this->assertCount(0, $bundle->currentItems()->get());
        $this->assertCount(1, $bundle->items()->get());
        $this->assertCount(0, ExamBundleItem::current()->get());

        $item->update(['removed_at' => null]); // re-add: same row, no duplicate
        $this->assertCount(1, $bundle->currentItems()->get());
        $this->assertSame(1, ExamBundleItem::count());
    }

    public function test_attempt_grant_link_nulls_when_grant_is_deleted(): void
    {
        $grant = ExamBundleGrant::factory()->create();
        $attempt = ExamAttempt::factory()->create(['bundle_grant_id' => $grant->id]);
        $this->assertSame($grant->id, $attempt->fresh()->bundle_grant_id);

        $grant->delete();
        $this->assertNull($attempt->fresh()->bundle_grant_id);
    }
}
