<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Enums\SubscriptionStatus;
use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Models\Subscription;
use App\Services\Entitlements\PlanService;
use App\Support\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SubscriptionController extends Controller
{
    public function show(Request $request, PlanService $plans): JsonResponse
    {
        $subscription = Subscription::query()->where('user_id', $request->user()->id)
            ->current()->with('plan')->orderByDesc('current_period_end')->first();

        return response()->json(['data' => [
            'tier' => $plans->tierFor($request->user())->value,
            'subscription' => $subscription ? [
                'tier' => $subscription->tier->value,
                'status' => $subscription->status->value,
                'plan' => [
                    'code' => $subscription->plan->code,
                    'name' => $subscription->plan->name,
                    'billing_interval' => $subscription->plan->billing_interval?->value,
                    'price_amount' => $subscription->plan->price_amount,
                    'currency' => $subscription->plan->currency,
                ],
                'current_period_start' => $subscription->current_period_start->toIso8601String(),
                'current_period_end' => $subscription->current_period_end->toIso8601String(),
                'cancel_at_period_end' => $subscription->cancel_at_period_end,
            ] : null,
        ]])->header('Cache-Control', 'no-store, private');
    }

    public function cancel(Request $request): JsonResponse
    {
        $user = $request->user();
        $subscription = DB::transaction(function () use ($user, $request) {
            $subscription = Subscription::query()->where('user_id', $user->id)->current()
                ->orderByDesc('current_period_end')->lockForUpdate()->first();
            if ($subscription === null) {
                throw ApiProblemException::conflict('subscription_not_active', 'There is no active subscription to cancel.');
            }
            if ($subscription->cancel_at_period_end) {
                return $subscription;
            }
            if ($subscription->provider !== null) {
                throw new ApiProblemException(503, 'Provider-backed cancellation is unavailable until the payment provider is configured.', 'payment_provider_unavailable');
            }

            $before = ['status' => $subscription->status->value, 'cancel_at_period_end' => false];
            $subscription->forceFill([
                'status' => SubscriptionStatus::CANCELED,
                'cancel_at_period_end' => true,
                'canceled_at' => now(),
            ])->save();
            AuditLogger::recordFor('subscription.cancel_scheduled', $subscription, $user, [
                'cancel_at_period_end' => true,
                'service_until' => $subscription->current_period_end->toIso8601String(),
            ], $before, $request, true);

            return $subscription->refresh();
        });

        return response()->json(['data' => [
            'status' => $subscription->status->value,
            'cancel_at_period_end' => $subscription->cancel_at_period_end,
            'service_until' => $subscription->current_period_end->toIso8601String(),
        ]])->header('Cache-Control', 'no-store, private');
    }
}
