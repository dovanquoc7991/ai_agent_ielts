<?php

namespace App\Models;

use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    use HasFactory;

    protected $fillable = [
        'public_id', 'user_id', 'status', 'payment_status', 'currency', 'subtotal_amount', 'discount_amount',
        'total_amount', 'coupon_code_id', 'coupon_code_snapshot', 'billing_name', 'billing_email', 'ip_address',
        'idempotency_key', 'idempotency_fingerprint',
    ];

    protected $hidden = ['idempotency_key', 'idempotency_fingerprint'];

    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'payment_status' => PaymentStatus::class,
            'subtotal_amount' => 'integer',
            'discount_amount' => 'integer',
            'total_amount' => 'integer',
            'fulfilled_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'refunded_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $order) {
            $order->number ??= self::generateNumber();
        });
    }

    /** "ORD-" + 8 uppercase alphanumerics (no 0/O/1/I), unique; the DB unique index is the backstop. */
    public static function generateNumber(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        do {
            $n = 'ORD-';
            for ($i = 0; $i < 8; $i++) {
                $n .= $alphabet[random_int(0, strlen($alphabet) - 1)];
            }
        } while (static::query()->where('number', $n)->exists());

        return $n;
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function coupon(): BelongsTo
    {
        return $this->belongsTo(CouponCode::class, 'coupon_code_id');
    }

    public function couponRedemptions(): HasMany
    {
        return $this->hasMany(CouponRedemption::class);
    }
}
