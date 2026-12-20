<?php

namespace App\Models;

use App\Enums\GrantSource;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A user's access window to a bundle. Usable = not revoked and starts_at <= now < expires_at. */
class ExamBundleGrant extends Model
{
    use HasFactory;

    protected $fillable = ['user_id', 'exam_bundle_id', 'source', 'payment_transaction_id', 'starts_at', 'expires_at', 'revoked_at'];

    protected function casts(): array
    {
        return [
            'source' => GrantSource::class,
            'starts_at' => 'datetime',
            'expires_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function scopeActive(Builder $q): Builder
    {
        return $q->whereNull('revoked_at')
            ->where('starts_at', '<=', now())
            ->where('expires_at', '>', now());
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function bundle(): BelongsTo
    {
        return $this->belongsTo(ExamBundle::class, 'exam_bundle_id');
    }

    public function paymentTransaction(): BelongsTo
    {
        return $this->belongsTo(PaymentTransaction::class);
    }
}
