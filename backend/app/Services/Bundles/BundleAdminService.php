<?php

namespace App\Services\Bundles;

use App\Enums\BundleStatus;
use App\Enums\GrantSource;
use App\Enums\PublicationStatus;
use App\Exceptions\ApiProblemException;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\ExamBundleItem;
use App\Models\ExamSet;
use App\Models\User;
use App\Services\Exams\ExamAdminService;
use App\Support\AuditLogger;
use App\Support\ImageSanitizer;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Admin authoring of exam bundles (ADR-023): CRUD, publish rules, soft item add/remove/reorder, thumbnail and admin
 * grants. Edits never touch existing grants (each grant stores its own dates).
 */
class BundleAdminService
{
    public const THUMBNAIL_DIR = 'bundle-thumbnails';

    private const FIELDS = ['title_en', 'title_vi', 'description_en', 'description_vi', 'price_amount', 'currency', 'validity_days', 'position'];

    public function __construct(private readonly BundleAccessService $access) {}

    // --- bundles ---------------------------------------------------------------------------------------------

    public function create(array $data, User $actor, ?Request $request = null): ExamBundle
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            $bundle = new ExamBundle(array_intersect_key($data, array_flip(self::FIELDS)));
            $bundle->title_vi = $this->nonBlank($data['title_vi'] ?? null) ?? $bundle->title_en;
            $bundle->slug = $this->uniqueSlug($data['slug'] ?? null, $bundle->title_en);
            $bundle->status = BundleStatus::DRAFT;
            $bundle->position ??= 0;
            $bundle->save();
            if (! empty($data['exam_set_ids'])) {
                $this->addItems($bundle, $data['exam_set_ids']);
            }
            AuditLogger::recordFor('bundle.created', $bundle, $actor, $this->snap($bundle), request: $request);

            return $bundle;
        });
    }

    public function update(ExamBundle $bundle, array $data, User $actor, ?Request $request = null): ExamBundle
    {
        return DB::transaction(function () use ($bundle, $data, $actor, $request) {
            $row = ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
            $before = $this->snap($row);
            $row->fill(array_intersect_key($data, array_flip(self::FIELDS)));
            if (array_key_exists('title_vi', $data) && $this->nonBlank($data['title_vi']) === null) {
                $row->title_vi = $row->title_en;
            }
            if (isset($data['slug']) && $data['slug'] !== $row->slug) {
                $row->slug = $this->uniqueSlug($data['slug'], $row->title_en, $row->id);
            }
            $status = isset($data['status']) ? BundleStatus::from($data['status']) : null;
            if ($status === BundleStatus::PUBLISHED && $row->status !== BundleStatus::PUBLISHED) {
                $this->assertPublishable($row);
            }
            if ($status !== null) {
                $row->status = $status;
            }
            if ($row->isDirty()) {
                $row->save();
                AuditLogger::recordFor('bundle.updated', $row, $actor, $this->snap($row), $before, $request);
            }

            return $row;
        });
    }

    /** DRAFT or ARCHIVED to PUBLISHED (rules checked), or to ARCHIVED. Idempotent. */
    public function setStatus(ExamBundle $bundle, BundleStatus $to, User $actor, ?Request $request = null): ExamBundle
    {
        return DB::transaction(function () use ($bundle, $to, $actor, $request) {
            $row = ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
            if ($row->status === $to) {
                return $row;
            }
            if ($to === BundleStatus::PUBLISHED) {
                $this->assertPublishable($row);
            }
            $before = $row->status->value;
            $row->forceFill(['status' => $to])->save();
            AuditLogger::recordFor($to === BundleStatus::PUBLISHED ? 'bundle.published' : 'bundle.archived', $row, $actor, ['status' => $to->value], ['status' => $before], $request);

            return $row;
        });
    }

    /** @throws ApiProblemException 409 bundle_not_publishable */
    private function assertPublishable(ExamBundle $bundle): void
    {
        $issues = [];
        if (! $bundle->currentItems()->exists()) {
            $issues[] = 'at_least_one_test_required';
        }
        if ($bundle->validity_days < 1) {
            $issues[] = 'validity_days_must_be_positive';
        }
        if ($bundle->price_amount < 0) {
            $issues[] = 'price_must_not_be_negative';
        }
        if (trim((string) $bundle->title_en) === '') {
            $issues[] = 'title_en_required';
        }
        if ($issues !== []) {
            throw ApiProblemException::conflict('bundle_not_publishable', 'The bundle cannot be published yet.', ['issues' => $issues]);
        }
    }

    // --- items -----------------------------------------------------------------------------------------------

    /**
     * Adds sets (PUBLISHED only). A soft-removed set is re-activated on its own row (added_at kept); a current one is
     * left alone.
     *
     * @param  list<string>  $setPublicIds
     */
    public function addItems(ExamBundle $bundle, array $setPublicIds, ?User $actor = null, ?Request $request = null): void
    {
        $ids = array_values(array_unique($setPublicIds));
        $sets = ExamSet::query()->whereIn('public_id', $ids)->get()->keyBy('public_id');
        $errors = [];
        foreach ($setPublicIds as $i => $id) {
            if (! isset($sets[$id])) {
                $errors["exam_set_ids.$i"] = ['The exam set does not exist.'];
            } elseif ($sets[$id]->status !== PublicationStatus::PUBLISHED) {
                $errors["exam_set_ids.$i"] = ['Only PUBLISHED exam sets can be added to a bundle.'];
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        DB::transaction(function () use ($bundle, $ids, $sets, $actor, $request) {
            ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
            $existing = ExamBundleItem::query()->where('exam_bundle_id', $bundle->id)->get()->keyBy('exam_set_id');
            $next = (int) $existing->max('position') + 1;
            $added = [];
            foreach ($ids as $id) {
                $set = $sets[$id];
                $item = $existing[$set->id] ?? null;
                if ($item === null) {
                    ExamBundleItem::query()->create(['exam_bundle_id' => $bundle->id, 'exam_set_id' => $set->id, 'position' => $next++, 'added_at' => now()]);
                    $added[] = $id;
                } elseif ($item->removed_at !== null) {
                    $item->forceFill(['removed_at' => null, 'position' => $next++])->save(); // same row, original added_at
                    $added[] = $id;
                }
            }
            if ($added !== [] && $actor !== null) {
                AuditLogger::recordFor('bundle.items_changed', $bundle, $actor, ['added' => $added], request: $request);
            }
        });
    }

    /** @throws ApiProblemException 409 bundle_needs_items */
    public function removeItem(ExamBundle $bundle, ExamSet $set, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($bundle, $set, $actor, $request) {
            $row = ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
            $item = ExamBundleItem::query()->where('exam_bundle_id', $bundle->id)->where('exam_set_id', $set->id)->firstOrFail();
            if ($item->removed_at !== null) {
                return;
            }
            if ($row->status === BundleStatus::PUBLISHED && $row->currentItems()->count() <= 1) {
                throw ApiProblemException::conflict('bundle_needs_items', 'A published bundle must keep at least one test. Archive it or add another test first.');
            }
            $item->forceFill(['removed_at' => now()])->save();
            AuditLogger::recordFor('bundle.items_changed', $row, $actor, ['removed' => [$set->public_id]], request: $request);
        });
    }

    /** @param list<string> $setPublicIds ordered ids of current items; unlisted ones follow in their old order */
    public function reorder(ExamBundle $bundle, array $setPublicIds, User $actor, ?Request $request = null): void
    {
        DB::transaction(function () use ($bundle, $setPublicIds, $actor, $request) {
            ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
            $current = $bundle->currentItems()->with('examSet:id,public_id')->get();
            $byPublic = $current->keyBy(fn (ExamBundleItem $i) => $i->examSet->public_id);
            $errors = [];
            foreach ($setPublicIds as $i => $id) {
                if (! isset($byPublic[$id])) {
                    $errors["exam_set_ids.$i"] = ['This exam set is not a current item of the bundle.'];
                }
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }
            $order = collect($setPublicIds)->unique()->map(fn ($id) => $byPublic[$id])
                ->concat($current->reject(fn ($i) => in_array($i->examSet->public_id, $setPublicIds, true)));
            foreach ($order->values() as $pos => $item) {
                if ($item->position !== $pos) {
                    $item->forceFill(['position' => $pos])->save();
                }
            }
            AuditLogger::recordFor('bundle.items_changed', $bundle, $actor, ['order' => $order->map(fn ($i) => $i->examSet->public_id)->values()->all()], request: $request);
        });
    }

    /**
     * Current items with their sets, plus the part number of PART_TEST sets.
     *
     * @return list<array<string, mixed>>
     */
    public function itemPayload(ExamBundle $bundle): array
    {
        $items = $bundle->currentItems()->with('examSet')->get();
        $parts = $this->partNumbers($items->pluck('examSet')->all());

        return $items->map(fn (ExamBundleItem $i) => [
            'exam_set_id' => $i->examSet->public_id, 'slug' => $i->examSet->slug, 'title' => $i->examSet->title,
            'kind' => $i->examSet->kind->value, 'skill' => $i->examSet->skill?->value, 'module' => $i->examSet->module->value,
            'part_number' => $parts[$i->examSet->id] ?? null, 'set_status' => $i->examSet->status->value,
            'sale_only' => (bool) $i->examSet->sale_only, 'position' => $i->position, 'added_at' => $i->added_at?->toIso8601String(),
        ])->values()->all();
    }

    /**
     * Part number (from the part label, like the part picker) of PART_TEST sets, one query.
     *
     * @param  iterable<ExamSet>  $sets
     * @return array<int, int> exam set id => part number
     */
    public function partNumbers(iterable $sets): array
    {
        $versionToSet = [];
        foreach ($sets as $set) {
            if ($set->kind->value === 'PART_TEST' && $set->current_version_id !== null) {
                $versionToSet[$set->current_version_id] = $set->id;
            }
        }
        if ($versionToSet === []) {
            return [];
        }
        $out = [];
        $rows = DB::table('exam_parts as p')->join('exam_sections as s', 's.id', '=', 'p.exam_section_id')
            ->whereIn('s.exam_version_id', array_keys($versionToSet))->orderBy('s.position')->orderBy('p.position')
            ->get(['s.exam_version_id', 'p.label']);
        foreach ($rows as $r) {
            $n = ExamAdminService::partNumber($r->label);
            $setId = $versionToSet[(int) $r->exam_version_id];
            if ($n !== null && ! isset($out[$setId])) {
                $out[$setId] = $n;
            }
        }

        return $out;
    }

    /**
     * Counts of CURRENT items and active learners, set as `admin_stats` on each bundle (two queries).
     *
     * @param  iterable<ExamBundle>  $bundles
     */
    public function annotate(iterable $bundles): void
    {
        $bundles = collect($bundles);
        if ($bundles->isEmpty()) {
            return;
        }
        $ids = $bundles->pluck('id')->all();
        $rows = DB::table('exam_bundle_items as i')->join('exam_sets as s', 's.id', '=', 'i.exam_set_id')
            ->whereIn('i.exam_bundle_id', $ids)->get(['i.exam_bundle_id', 'i.removed_at', 's.kind', 's.skill'])->groupBy('exam_bundle_id');
        $now = now();
        $learners = ExamBundleGrant::query()->whereIn('exam_bundle_id', $ids)->whereNull('revoked_at')
            ->where('starts_at', '<=', $now)->where('expires_at', '>', $now)
            ->groupBy('exam_bundle_id')->selectRaw('exam_bundle_id, COUNT(DISTINCT user_id) as n')->pluck('n', 'exam_bundle_id');
        foreach ($bundles as $b) {
            $all = $rows[$b->id] ?? collect();
            $cur = $all->whereNull('removed_at');
            $b->setAttribute('admin_stats', [
                'counts' => [
                    'total' => $cur->count(),
                    'reading' => $cur->where('skill', 'READING')->count(),
                    'listening' => $cur->where('skill', 'LISTENING')->count(),
                    'part_tests' => $cur->where('kind', 'PART_TEST')->count(),
                    'full_tests' => $cur->whereIn('kind', ['SKILL_TEST', 'FULL_MOCK'])->count(),
                ],
                'removed_count' => $all->count() - $cur->count(),
                'learners_active' => (int) ($learners[$b->id] ?? 0),
            ]);
        }
    }

    // --- thumbnail -------------------------------------------------------------------------------------------

    public function setThumbnail(ExamBundle $bundle, UploadedFile $file, User $actor, ?Request $request = null): ExamBundle
    {
        $clean = app(ImageSanitizer::class)->sanitize($file, 'thumbnail', ExamAdminService::THUMBNAIL_MAX_KB, 64, 4096);
        $name = self::THUMBNAIL_DIR.'/'.$bundle->public_id.'-'.bin2hex(random_bytes(16)).'.'.$clean['ext'];
        $disk = Storage::disk('public');
        if (! $disk->put($name, $clean['data'], 'public')) {
            throw new \RuntimeException('The bundle thumbnail could not be stored.');
        }
        try {
            [$row, $old] = DB::transaction(function () use ($bundle, $name, $actor, $request) {
                $row = ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
                $old = $row->thumbnail_path;
                $row->forceFill(['thumbnail_path' => $name])->save();
                AuditLogger::recordFor('bundle.thumbnail_updated', $row, $actor, ['thumbnail_path' => $name], ['thumbnail_path' => $old], $request);

                return [$row, $old];
            });
        } catch (\Throwable $e) {
            $disk->delete($name);

            throw $e;
        }
        $this->deleteOwnThumbnail($row, $old, $name);

        return $row;
    }

    public function removeThumbnail(ExamBundle $bundle, User $actor, ?Request $request = null): ExamBundle
    {
        [$row, $old] = DB::transaction(function () use ($bundle, $actor, $request) {
            $row = ExamBundle::query()->lockForUpdate()->findOrFail($bundle->id);
            $old = $row->thumbnail_path;
            if ($old !== null) {
                $row->forceFill(['thumbnail_path' => null])->save();
                AuditLogger::recordFor('bundle.thumbnail_removed', $row, $actor, ['thumbnail_path' => null], ['thumbnail_path' => $old], $request);
            }

            return [$row, $old];
        });
        $this->deleteOwnThumbnail($row, $old, null);

        return $row;
    }

    private function deleteOwnThumbnail(ExamBundle $bundle, ?string $path, ?string $keep): void
    {
        $pattern = '#^'.self::THUMBNAIL_DIR.'/'.preg_quote($bundle->public_id, '#').'-[a-f0-9]{32}\.(png|jpg)$#';
        if ($path && $path !== $keep && preg_match($pattern, $path)) {
            Storage::disk('public')->delete($path);
        }
    }

    // --- grants ----------------------------------------------------------------------------------------------

    /** @throws ApiProblemException 409 bundle_already_owned */
    public function grantTo(ExamBundle $bundle, User $user, ?CarbonInterface $expiresAt, User $actor, ?Request $request = null): ExamBundleGrant
    {
        return DB::transaction(function () use ($bundle, $user, $expiresAt, $actor, $request) {
            User::query()->whereKey($user->id)->lockForUpdate()->first();
            $this->access->assertNotOwned($user, $bundle);
            $grant = $this->access->createGrant($user, $bundle, GrantSource::ADMIN, $expiresAt);
            AuditLogger::recordFor('bundle.granted', $grant, $actor, [
                'bundle' => $bundle->public_id, 'user_id' => $user->id, 'expires_at' => $grant->expires_at->toIso8601String(),
            ], request: $request);

            return $grant;
        });
    }

    public function revoke(ExamBundleGrant $grant, User $actor, ?Request $request = null): ExamBundleGrant
    {
        return DB::transaction(function () use ($grant, $actor, $request) {
            $row = ExamBundleGrant::query()->lockForUpdate()->findOrFail($grant->id);
            if ($row->revoked_at === null) {
                $row->forceFill(['revoked_at' => now()])->save();
                AuditLogger::recordFor('bundle.grant_revoked', $row, $actor, ['bundle_id' => $row->exam_bundle_id, 'user_id' => $row->user_id], request: $request);
            }

            return $row;
        });
    }

    /** @return Builder<ExamBundleGrant> */
    public function grantsQuery(ExamBundle $bundle, ?string $status): Builder
    {
        $now = now();
        $q = ExamBundleGrant::query()->where('exam_bundle_id', $bundle->id)->with('user:id,name,email');

        return match ($status) {
            'REVOKED' => $q->whereNotNull('revoked_at'),
            'ACTIVE' => $q->active(),
            'EXPIRED' => $q->whereNull('revoked_at')->where('expires_at', '<=', $now),
            default => $q,
        };
    }

    // --- helpers ---------------------------------------------------------------------------------------------

    private function nonBlank(?string $v): ?string
    {
        $v = trim((string) $v);

        return $v === '' ? null : $v;
    }

    private function uniqueSlug(?string $wanted, string $title, ?int $ignoreId = null): string
    {
        $base = Str::slug(Str::limit($wanted ?: $title, 150, '')) ?: 'bundle';
        $slug = $base;
        for ($i = 2; ExamBundle::query()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))->exists(); $i++) {
            $slug = $base.'-'.$i;
        }

        return $slug;
    }

    /** @return array<string, mixed> */
    private function snap(ExamBundle $b): array
    {
        return $b->only(['slug', 'title_en', 'title_vi', 'price_amount', 'currency', 'validity_days', 'position']) + ['status' => $b->status?->value];
    }
}
