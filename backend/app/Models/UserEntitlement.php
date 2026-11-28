<?php

namespace App\Models;

use App\Enums\EntitlementKind;
use App\Enums\EntitlementSource;
use App\Enums\EntitlementStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

class UserEntitlement extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id', 'order_item_id', 'sequence', 'package_id', 'source', 'kind', 'status', 'tests_total',
        'tests_used', 'is_unlimited_tests', 'starts_at', 'expires_at', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'source' => EntitlementSource::class,
            'kind' => EntitlementKind::class,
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
