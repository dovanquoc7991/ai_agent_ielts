<?php

namespace App\Models;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use App\Enums\PlanTier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

class UserEntitlement extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id', 'order_item_id', 'sequence', 'package_id', 'source', 'kind', 'tier', 'status', 'tests_total',
        'tests_used', 'is_unlimited_tests', 'starts_at', 'expires_at', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'source' => EntitlementSource::class,
            'kind' => EntitlementKind::class,
            'tier' => PlanTier::class,
            'status' => EntitlementStatus::class,
            'tests_total' => 'integer',
            'tests_used' => 'integer',
            'is_unlimited_tests' => 'boolean',
            'starts_at' => 'datetime',
            'expires_at' => 'datetime',
            'revoked_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    public function testsRemaining(): ?int
    {
        return $this->is_unlimited_tests ? null : max(0, (int) $this->tests_total - $this->tests_used);
    }

    /** Effective usability, computed (not trusted from stored status alone). */
    public function isUsable(?Carbon $now = null): bool
    {
        $now ??= now();

        return $this->status === EntitlementStatus::ACTIVE
            && ($this->starts_at === null || $this->starts_at->lte($now))
            && ($this->expires_at === null || $this->expires_at->gt($now))
            && ($this->is_unlimited_tests || $this->tests_used < (int) $this->tests_total);
    }

    /** Usable right now (matches isUsable()). */
    public function scopeUsable(Builder $q, ?Carbon $now = null): Builder
    {
        $now ??= now();

        return $q->where('status', EntitlementStatus::ACTIVE->value)
            ->where(fn ($w) => $w->whereNull('starts_at')->orWhere('starts_at', '<=', $now))
            ->where(fn ($w) => $w->whereNull('expires_at')->orWhere('expires_at', '>', $now))
            ->where(fn ($w) => $w->where('is_unlimited_tests', true)->orWhereColumn('tests_used', '<', 'tests_total'));
    }

    /** Everything but the free trial (legacy trial rows are not packages and never confer a plan). */
    public function scopeExcludingTrials(Builder $q): Builder
    {
        return $q->whereDoesntHave('features', fn ($f) => $f->where('feature_key', 'like', 'trial\_%'));
    }

    /** Held packages: usable, scheduled (future start) or suspended; not lapsed by date or usage. */
    public function scopeHeld(Builder $q, ?Carbon $now = null): Builder
    {
        $now ??= now();

        return $q->whereIn('status', [EntitlementStatus::ACTIVE->value, EntitlementStatus::SUSPENDED->value])
            ->where(fn ($w) => $w->whereNull('expires_at')->orWhere('expires_at', '>', $now))
            ->where(fn ($w) => $w->where('is_unlimited_tests', true)->orWhereColumn('tests_used', '<', 'tests_total'));
    }

    public function scopeLapsed(Builder $q, ?Carbon $now = null): Builder
    {
        return $q->whereNotIn('id', self::query()->held($now)->select('id'));
    }

    public function effectiveState(?Carbon $now = null): string
    {
        $now ??= now();
        if ($this->status === EntitlementStatus::REVOKED || $this->status === EntitlementStatus::SUSPENDED) {
            return $this->status->value;
        }
        if ($this->status === EntitlementStatus::EXPIRED || ($this->expires_at && $this->expires_at->lte($now))) {
            return 'EXPIRED';
        }
        if ($this->status === EntitlementStatus::EXHAUSTED
            || (! $this->is_unlimited_tests && $this->tests_used >= (int) $this->tests_total)) {
            return 'EXHAUSTED';
        }

        return $this->starts_at && $this->starts_at->gt($now) ? 'SCHEDULED' : 'ACTIVE';
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function orderItem(): BelongsTo
    {
        return $this->belongsTo(OrderItem::class);
    }

    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class)->withTrashed();
    }

    public function features(): HasMany
    {
        return $this->hasMany(EntitlementFeature::class);
    }

    public function usages(): HasMany
    {
        return $this->hasMany(EntitlementUsage::class);
    }
}
