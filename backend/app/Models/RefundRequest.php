<?php

namespace App\Models;

use App\Enums\RefundRequestStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RefundRequest extends Model
{
    protected $fillable = [
        'public_id', 'payment_transaction_id', 'user_id', 'requested_by', 'source', 'status', 'reason', 'requested_amount',
        'approved_amount', 'reviewed_by', 'reviewed_at', 'admin_note', 'provider_refund_reference', 'refunded_at',
    ];

    protected function casts(): array
    {
        return [
            'status' => RefundRequestStatus::class,
            'requested_amount' => 'integer',
            'approved_amount' => 'integer',
            'reviewed_at' => 'datetime',
            'refunded_at' => 'datetime',
        ];
    }

    public function payment(): BelongsTo
    {
        return $this->belongsTo(PaymentTransaction::class, 'payment_transaction_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }
}
