<?php

namespace App\Services\Admin;

use App\Http\Requests\Api\V1\Admin\PackageRequest;
use App\Models\Package;
use App\Models\User;
use App\Models\WebsiteSetting;
use App\Support\AuditLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Package writes. Editing a package never touches order_items (purchase snapshots) or existing entitlements:
 * activation reads the snapshot, never the live package.
 */
class PackageAdminService
{
    /** @return array<string, mixed> auditable view (incl. features) */
    public function snapshot(Package $p): array
    {
        $p->loadMissing('features');
        $out = [];
        foreach ($p->only(PackageRequest::FIELDS) as $k => $v) {
            $out[$k] = $v instanceof \BackedEnum ? $v->value : $v;
        }

        return $out + [
            'currency' => $p->currency,
            'archived' => $p->trashed(),
            'features' => $p->features->map(fn ($f) => $f->only(['label', 'feature_key', 'is_highlight']))->values()->all(),
        ];
    }

    private function normalize(array $attrs, ?Package $existing): array
    {
        $type = $attrs['type'] ?? $existing?->type?->value;
        if (in_array($type, ['MONTHLY', 'YEARLY'], true)) {
            $attrs['unlimited_tests'] = true;
            $attrs['tests_total'] = null;
        }
        if (! empty($attrs['unlimited_tests'])) {
            $attrs['tests_total'] = null;
        }

        return $attrs;
    }

    public function create(array $data, User $actor, Request $request): Package
    {
        return DB::transaction(function () use ($data, $actor, $request) {
            $attrs = $this->normalize(array_intersect_key($data, array_flip(PackageRequest::FIELDS)), null);
            $attrs['slug'] = $this->uniqueSlug(($attrs['slug'] ?? null) ?: $attrs['name']);
            $attrs['currency'] = $this->currency();
            $attrs += ['status' => 'DRAFT'];

            $package = Package::create($attrs);
            $this->syncFeatures($package, $data['features'] ?? []);
            $package->refresh()->load('features');
            AuditLogger::recordFor('package.created', $package, $actor, $this->snapshot($package), request: $request);

            return $package;
        });
    }

    public function update(Package $package, array $data, User $actor, Request $request): Package
    {
        return DB::transaction(function () use ($package, $data, $actor, $request) {
            $before = $this->snapshot($package);
            $attrs = $this->normalize(array_intersect_key($data, array_flip(PackageRequest::FIELDS)), $package);
            if (array_key_exists('slug', $attrs) && ($attrs['slug'] === null || $attrs['slug'] === '')) {
                unset($attrs['slug']);
            }
            $package->fill($attrs)->save();
            if (array_key_exists('features', $data)) {
                $this->syncFeatures($package, $data['features']);
            }
            $package->refresh()->load('features');
            AuditLogger::recordFor('package.updated', $package, $actor, $this->snapshot($package), $before, $request);

            return $package;
        });
    }

    public function archive(Package $package, User $actor, Request $request): Package
    {
        return DB::transaction(function () use ($package, $actor, $request) {
            if (! $package->trashed()) {
                $package->delete();
                AuditLogger::recordFor('package.archived', $package, $actor, ['archived' => true], ['archived' => false], $request);
            }

            return $package;
        });
    }

    public function restore(Package $package, User $actor, Request $request): Package
    {
        return DB::transaction(function () use ($package, $actor, $request) {
            if ($package->trashed()) {
                $package->restore();
                AuditLogger::recordFor('package.restored', $package, $actor, ['archived' => false], ['archived' => true], $request);
            }

            return $package;
        });
    }

    /** Replace the feature list; array order is the display order. */
    private function syncFeatures(Package $package, array $features): void
    {
        $package->features()->delete();
        foreach (array_values($features) as $i => $f) {
            $package->features()->create([
                'label' => $f['label'],
                'feature_key' => $f['feature_key'] ?? null,
                'is_highlight' => (bool) ($f['is_highlight'] ?? false),
                'sort_order' => $i,
            ]);
        }
    }

    /** Unique across archived packages too (the DB unique index includes soft-deleted rows). */
    private function uniqueSlug(string $source): string
    {
        $base = Str::slug(Str::limit($source, 140, '')) ?: 'package';
        $slug = $base;
        for ($i = 2; Package::withTrashed()->where('slug', $slug)->exists(); $i++) {
            $slug = $base.'-'.$i;
        }

        return $slug;
    }

    private function currency(): string
    {
        $c = WebsiteSetting::query()->where('key', 'currency')->value('value');

        return is_string($c) && preg_match('/^[A-Z]{3}$/', $c) ? $c : 'USD';
    }
}
