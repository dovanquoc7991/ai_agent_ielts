<?php

namespace App\Models;

use App\Enums\PlanTier;
use App\Enums\SubscriptionStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

class Subscription extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id', 'plan_id', 'tier', 'status', 'current_period_start', 'current_period_end',
        'cancel_at_period_end', 'canceled_at', 'provider', 'provider_ref',
    ];

    protected function casts(): array
    {
        return [
            'tier' => PlanTier::class,
            'status' => SubscriptionStatus::class,
            'current_period_start' => 'datetime',
            'current_period_end' => 'datetime',
            'cancel_at_period_end' => 'boolean',
            'canceled_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(SubscriptionPlan::class, 'plan_id');
    }

    /** Covers the period at the given time. A canceled subscription stays usable until its period ends. */
    public function scopeCurrent(Builder $q, ?Carbon $now = null): Builder
    {
        $now ??= now();

        return $q->whereIn('status', [SubscriptionStatus::ACTIVE, SubscriptionStatus::CANCELED])
            ->where('current_period_start', '<=', $now)
            ->where('current_period_end', '>', $now);
    }
}
