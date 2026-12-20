<?php

namespace App\Services\Payments;

use App\Enums\PaymentStatus;
use App\Enums\RefundRequestStatus;
use App\Exceptions\ApiProblemException;
use App\Models\ExamBundleGrant;
use App\Models\PaymentTransaction;
use App\Models\RefundRequest;
use App\Models\User;
use App\Support\AuditLogger;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class RefundRequestService
{
    public function request(
        PaymentTransaction $payment,
        User $owner,
        User $actor,
        ?int $requestedAmount,
        string $reason,
        string $source,
        ?Request $request = null,
    ): RefundRequest {
        return DB::transaction(function () use ($payment, $owner, $actor, $requestedAmount, $reason, $source, $request) {
            $lockedPayment = PaymentTransaction::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();
            if ($lockedPayment->user_id !== $owner->id) {
                throw new ModelNotFoundException;
            }
            if (! in_array($lockedPayment->status, [PaymentStatus::SUCCEEDED, PaymentStatus::PARTIALLY_REFUNDED], true)) {
                throw ApiProblemException::conflict('payment_not_refundable', 'Only successful payments can be refunded.');
            }

            $pending = RefundRequest::query()->where('payment_transaction_id', $lockedPayment->id)
                ->whereIn('status', [RefundRequestStatus::REQUESTED->value, RefundRequestStatus::APPROVED->value])->exists();
            if ($pending) {
                throw ApiProblemException::conflict('refund_request_pending', 'A refund request is already being reviewed or processed.');
            }

            $remaining = (int) $lockedPayment->amount - (int) $lockedPayment->refunded_amount;
            $amount = $requestedAmount ?? $remaining;
            if ($amount < 1 || $amount > $remaining) {
                throw ApiProblemException::conflict('refund_amount_invalid', 'The requested amount exceeds the refundable balance.');
            }

            $refund = RefundRequest::query()->create([
                'public_id' => (string) Str::ulid(),
                'payment_transaction_id' => $lockedPayment->id,
                'user_id' => $owner->id,
                'requested_by' => $actor->id,
                'source' => $source,
                'status' => RefundRequestStatus::REQUESTED,
                'reason' => $reason,
                'requested_amount' => $amount,
            ]);
            AuditLogger::recordFor('payment.refund_requested', $refund, $actor, [
                'payment_id' => $lockedPayment->public_id, 'amount' => $amount, 'source' => $source,
            ], request: $request, strict: true);

            return $refund->load('payment');
        });
    }

    public function approve(RefundRequest $refund, User $admin, ?int $approvedAmount, ?string $note, ?Request $request = null): RefundRequest
    {
        return DB::transaction(function () use ($refund, $admin, $approvedAmount, $note, $request) {
            $lockedPayment = PaymentTransaction::query()->whereKey($refund->payment_transaction_id)->lockForUpdate()->firstOrFail();
            $lockedRefund = RefundRequest::query()->whereKey($refund->id)->lockForUpdate()->firstOrFail();
            if ($lockedRefund->status !== RefundRequestStatus::REQUESTED) {
                throw ApiProblemException::conflict('refund_request_not_pending', 'Only pending refund requests can be reviewed.');
            }
            $amount = $approvedAmount ?? (int) $lockedRefund->requested_amount;
            $remaining = (int) $lockedPayment->amount - (int) $lockedPayment->refunded_amount;
            if ($amount < 1 || $amount > (int) $lockedRefund->requested_amount || $amount > $remaining) {
                throw ApiProblemException::conflict('refund_amount_invalid', 'The approved amount exceeds the requested amount or refundable balance.');
            }

            $lockedRefund->forceFill([
                'status' => RefundRequestStatus::APPROVED,
                'approved_amount' => $amount,
                'reviewed_by' => $admin->id,
                'reviewed_at' => now(),
                'admin_note' => $note,
            ])->save();
            AuditLogger::recordFor('payment.refund_approved', $lockedRefund, $admin, [
                'approved_amount' => $amount,
            ], ['status' => RefundRequestStatus::REQUESTED->value], $request, true);

            return $lockedRefund->load('payment');
        });
    }

    public function reject(RefundRequest $refund, User $admin, string $note, ?Request $request = null): RefundRequest
    {
        return DB::transaction(function () use ($refund, $admin, $note, $request) {
            PaymentTransaction::query()->whereKey($refund->payment_transaction_id)->lockForUpdate()->firstOrFail();
            $lockedRefund = RefundRequest::query()->whereKey($refund->id)->lockForUpdate()->firstOrFail();
            if ($lockedRefund->status !== RefundRequestStatus::REQUESTED) {
                throw ApiProblemException::conflict('refund_request_not_pending', 'Only pending refund requests can be reviewed.');
            }

            $lockedRefund->forceFill([
                'status' => RefundRequestStatus::REJECTED,
                'reviewed_by' => $admin->id,
                'reviewed_at' => now(),
                'admin_note' => $note,
            ])->save();
            AuditLogger::recordFor('payment.refund_rejected', $lockedRefund, $admin, [
                'note' => $note,
            ], ['status' => RefundRequestStatus::REQUESTED->value], $request, true);

            return $lockedRefund->load('payment');
        });
    }

    public function markRefunded(RefundRequest $refund, User $admin, string $providerReference, ?Request $request = null): RefundRequest
    {
        return DB::transaction(function () use ($refund, $admin, $providerReference, $request) {
            $lockedPayment = PaymentTransaction::query()->whereKey($refund->payment_transaction_id)->lockForUpdate()->firstOrFail();
            $lockedRefund = RefundRequest::query()->whereKey($refund->id)->lockForUpdate()->firstOrFail();
            if ($lockedRefund->status !== RefundRequestStatus::APPROVED || $lockedRefund->approved_amount === null) {
                throw ApiProblemException::conflict('refund_not_approved', 'The refund must be approved before it can be marked complete.');
            }

            $totalRefunded = (int) $lockedPayment->refunded_amount + (int) $lockedRefund->approved_amount;
            if ($totalRefunded > (int) $lockedPayment->amount) {
                throw ApiProblemException::conflict('refund_amount_invalid', 'The refund exceeds the payment amount.');
            }

            $lockedPayment->forceFill([
                'refunded_amount' => $totalRefunded,
                'status' => $totalRefunded === (int) $lockedPayment->amount
                    ? PaymentStatus::REFUNDED
                    : PaymentStatus::PARTIALLY_REFUNDED,
            ])->save();
            if ($lockedPayment->status === PaymentStatus::REFUNDED && $lockedPayment->exam_bundle_id !== null) {
                // ADR-023: a full refund of a bundle payment revokes the grant it created; a partial one does not.
                ExamBundleGrant::query()->where('payment_transaction_id', $lockedPayment->id)->whereNull('revoked_at')->update(['revoked_at' => now()]);
            }
            $lockedRefund->forceFill([
                'status' => RefundRequestStatus::REFUNDED,
                'provider_refund_reference' => $providerReference,
                'refunded_at' => now(),
            ])->save();
            AuditLogger::recordFor('payment.refund_completed', $lockedRefund, $admin, [
                'amount' => $lockedRefund->approved_amount, 'provider_refund_reference' => $providerReference,
                'payment_status' => $lockedPayment->status->value,
            ], ['status' => RefundRequestStatus::APPROVED->value], $request, true);

            return $lockedRefund->load('payment');
        });
    }
}
