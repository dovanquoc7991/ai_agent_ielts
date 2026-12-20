<?php

namespace App\Services\Bundles;

use App\Enums\BundleStatus;
use App\Enums\ExamMode;
use App\Enums\GrantSource;
use App\Exceptions\ApiProblemException;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Student side of exam bundles (ADR-023): the access rule (grant x bundle item), the shop payload, trial claims and
 * grant creation. Access rule (SCHEMA 28): a grant reaches set S when it is usable (not revoked, starts_at <= now <
 * expires_at) and the bundle has an item for S with removed_at IS NULL OR added_at <= grant.starts_at.
 */
class BundleAccessService
{
    /** @return Builder<ExamBundleGrant> usable grants of the user joined to the items they reach (columns of the grant only) */
    private function reaching(User $user): Builder
    {
        $now = now();

        return ExamBundleGrant::query()->select('exam_bundle_grants.*')
            ->join('exam_bundle_items as i', 'i.exam_bundle_id', '=', 'exam_bundle_grants.exam_bundle_id')
            ->where('exam_bundle_grants.user_id', $user->id)
            ->whereNull('exam_bundle_grants.revoked_at')
            ->where('exam_bundle_grants.starts_at', '<=', $now)->where('exam_bundle_grants.expires_at', '>', $now)
            ->where(fn ($q) => $q->whereNull('i.removed_at')->orWhereColumn('i.added_at', '<=', 'exam_bundle_grants.starts_at'));
    }

    /** The usable grant (latest expiry) that reaches the set, or null. */
    public function grantFor(User $user, int $examSetId): ?ExamBundleGrant
    {
        return $this->reaching($user)->where('i.exam_set_id', $examSetId)->orderByDesc('exam_bundle_grants.expires_at')->orderByDesc('exam_bundle_grants.id')->first();
    }

    /**
     * @param  list<int>  $setIds
     * @return array<int, true> set ids reached by a usable grant (one query)
     */
    public function ownedSetIds(User $user, array $setIds): array
    {
        if ($setIds === []) {
            return [];
        }

        return $this->reaching($user)->whereIn('i.exam_set_id', $setIds)->toBase()->select('i.exam_set_id')->distinct()->pluck('exam_set_id')
            ->mapWithKeys(fn ($id) => [(int) $id => true])->all();
    }

    /**
     * Up to 3 PUBLISHED bundles that currently contain each set (the "get this in" hint), one query.
     *
     * @param  list<int>  $setIds
     * @return array<int, list<array<string, mixed>>> keyed by exam set id
     */
    public function bundlesContaining(array $setIds): array
    {
        if ($setIds === []) {
            return [];
        }
        $rows = DB::table('exam_bundle_items as i')->join('exam_bundles as b', 'b.id', '=', 'i.exam_bundle_id')
            ->whereIn('i.exam_set_id', $setIds)->whereNull('i.removed_at')->where('b.status', BundleStatus::PUBLISHED->value)
            ->orderBy('b.position')->orderBy('b.id')
            ->get(['i.exam_set_id', 'b.public_id', 'b.slug', 'b.title_en', 'b.title_vi', 'b.price_amount', 'b.currency']);
        $out = [];
        foreach ($rows as $r) {
            $list = &$out[(int) $r->exam_set_id];
            if (count($list ?? []) < 3) {
                $list[] = [
                    'id' => $r->public_id, 'slug' => $r->slug, 'title_en' => $r->title_en, 'title_vi' => $r->title_vi,
                    'price_amount' => (int) $r->price_amount, 'currency' => $r->currency, 'is_trial' => (int) $r->price_amount === 0,
                ];
            }
            unset($list);
        }

        return $out;
    }

    /** 403 bundle_required for a sale-only set the user does not own. */
    public function bundleRequired(int $examSetId): ApiProblemException
    {
        return new ApiProblemException(403, 'This test is only available through a bundle.', 'bundle_required', [
            'bundles' => $this->bundlesContaining([$examSetId])[$examSetId] ?? [],
            'links' => ['bundles' => '/bundles'],
        ]);
    }

    /**
     * Sets `shop` (counts, sample titles, ownership, trial eligibility) and `shop_items` on each bundle: three
     * queries for the whole list. Only sets that are PUBLISHED count.
     *
     * @param  Collection<int, ExamBundle>  $bundles
     */
    public function annotate(User $user, Collection $bundles): void
    {
        if ($bundles->isEmpty()) {
            return;
        }
        $ids = $bundles->pluck('id')->all();
        $items = DB::table('exam_bundle_items as i')->join('exam_sets as s', 's.id', '=', 'i.exam_set_id')
            ->whereIn('i.exam_bundle_id', $ids)->whereNull('i.removed_at')->where('s.status', 'PUBLISHED')
            ->orderBy('i.position')->orderBy('i.id')
            ->select(['i.exam_bundle_id', 's.public_id', 's.slug', 's.title', 's.kind', 's.skill'])
            ->selectRaw('(select p.label from exam_parts p join exam_sections es on es.id = p.exam_section_id
                where es.exam_version_id = s.current_version_id order by es.position, p.position limit 1) as part_label')
            ->get()->groupBy('exam_bundle_id');

        $grants = ExamBundleGrant::query()->where('user_id', $user->id)->whereIn('exam_bundle_id', $ids)->get()->groupBy('exam_bundle_id');
        $now = now();

        foreach ($bundles as $bundle) {
            $rows = $items[$bundle->id] ?? collect();
            $mine = $grants[$bundle->id] ?? collect();
            $active = $mine->filter(fn (ExamBundleGrant $g) => $g->revoked_at === null && $g->starts_at <= $now && $g->expires_at > $now)->sortByDesc('expires_at')->first();
            $bundle->setAttribute('shop', [
                'tests_count' => $rows->count(),
                'counts' => [
                    'reading' => $rows->where('skill', 'READING')->count(),
                    'listening' => $rows->where('skill', 'LISTENING')->count(),
                    'part_tests' => $rows->where('kind', ExamMode::PART_TEST->value)->count(),
                    'full_tests' => $rows->whereIn('kind', [ExamMode::SKILL_TEST->value, ExamMode::FULL_MOCK->value])->count(),
                ],
                'sample_titles' => $rows->take(5)->pluck('title')->values()->all(),
                'owned' => $active !== null,
                'expires_at' => $active?->expires_at?->toIso8601String(),
                'can_claim_trial' => $bundle->isTrial() && $active === null && ! $mine->contains(fn (ExamBundleGrant $g) => $g->source === GrantSource::TRIAL),
            ]);
            $bundle->setAttribute('shop_items', $rows->all());
        }
    }

    /** @return Builder<ExamBundle> */
    public function shopQuery(): Builder
    {
        return ExamBundle::query()->published();
    }

    /**
     * Free trial claim: one TRIAL grant per user and bundle, ever. Runs under the user row lock so double clicks and
     * parallel requests cannot create two grants.
     *
     * @throws ApiProblemException 409 bundle_not_free / bundle_already_owned / trial_already_claimed
     */
    public function claimTrial(User $user, ExamBundle $bundle, ?Request $request = null): ExamBundleGrant
    {
        if (! $bundle->isTrial()) {
            throw ApiProblemException::conflict('bundle_not_free', 'This bundle is not free. Use purchase instead.');
        }

        return DB::transaction(function () use ($user, $bundle, $request) {
            User::query()->whereKey($user->id)->lockForUpdate()->first();
            $this->assertNotOwned($user, $bundle);
            if (ExamBundleGrant::query()->where('user_id', $user->id)->where('exam_bundle_id', $bundle->id)->where('source', GrantSource::TRIAL->value)->exists()) {
                throw ApiProblemException::conflict('trial_already_claimed', 'You have already claimed this free trial.');
            }
            $grant = $this->createGrant($user, $bundle, GrantSource::TRIAL);
            AuditLogger::recordFor('bundle.trial_claimed', $grant, $user, ['bundle' => $bundle->public_id, 'expires_at' => $grant->expires_at->toIso8601String()], request: $request);

            return $grant;
        });
    }

    /** @throws ApiProblemException 409 bundle_already_owned */
    public function assertNotOwned(User $user, ExamBundle $bundle): void
    {
        if (ExamBundleGrant::query()->active()->where('user_id', $user->id)->where('exam_bundle_id', $bundle->id)->exists()) {
            throw ApiProblemException::conflict('bundle_already_owned', 'You already have access to this bundle.');
        }
    }

    /** Grant starting now; `$expiresAt` defaults to now + the bundle's current validity_days (stored on the grant). */
    public function createGrant(User $user, ExamBundle $bundle, GrantSource $source, ?\DateTimeInterface $expiresAt = null, ?int $paymentTransactionId = null): ExamBundleGrant
    {
        $now = now();

        return ExamBundleGrant::query()->create([
            'user_id' => $user->id, 'exam_bundle_id' => $bundle->id, 'source' => $source,
            'payment_transaction_id' => $paymentTransactionId,
            'starts_at' => $now, 'expires_at' => $expiresAt ?? $now->copy()->addDays($bundle->validity_days),
        ]);
    }

    /**
     * The caller's grants (newest first, max 100) with `tests_count` set as an attribute: sets each grant reaches.
     *
     * @return Collection<int, ExamBundleGrant>
     */
    public function myGrants(User $user): Collection
    {
        $grants = ExamBundleGrant::query()->where('user_id', $user->id)->with('bundle')->orderByDesc('id')->limit(100)->get();
        if ($grants->isEmpty()) {
            return $grants;
        }
        $items = DB::table('exam_bundle_items as i')->join('exam_sets as s', 's.id', '=', 'i.exam_set_id')
            ->whereIn('i.exam_bundle_id', $grants->pluck('exam_bundle_id')->unique()->all())->where('s.status', 'PUBLISHED')
            ->get(['i.exam_bundle_id', 'i.added_at', 'i.removed_at'])->groupBy('exam_bundle_id');
        foreach ($grants as $grant) {
            $start = $grant->starts_at;
            $grant->setAttribute('tests_count', ($items[$grant->exam_bundle_id] ?? collect())->filter(
                fn ($r) => $r->removed_at === null || Carbon::parse($r->added_at, 'UTC') <= $start,
            )->count());
        }

        return $grants;
    }
}
