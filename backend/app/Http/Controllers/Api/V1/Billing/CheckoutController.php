<?php

namespace App\Http\Controllers\Api\V1\Billing;

use App\Contracts\Payments\PaymentGateway;
use App\Enums\PackageStatus;
use App\Enums\PlanTier;
use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Models\Subscription;
use App\Models\SubscriptionPlan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CheckoutController extends Controller
{
    public function __invoke(Request $request, PaymentGateway $gateway): JsonResponse
    {
        $user = $request->user();
        if ($user->isAdmin()) {
            throw ApiProblemException::conflict('admin_premium_default', 'Admin accounts already have Premium access.');
        }
        if (! $user->hasVerifiedEmail()) {
            throw new ApiProblemException(403, 'Verify your email before purchasing a paid plan.', 'email_verification_required');
        }

        $request->merge(['idempotency_key' => $request->header('Idempotency-Key')]);
        $data = $request->validate([
            'plan_code' => ['required', 'string', 'max:64'],
            'payment_method' => ['required', Rule::in(['MOMO_WALLET', 'BANK_CARD'])],
            'idempotency_key' => ['required', 'string', 'max:80'],
        ]);
        $plan = SubscriptionPlan::query()
            ->where('code', $data['plan_code'])
            ->where('status', PackageStatus::ACTIVE->value)
            ->firstOrFail();

        if ($plan->tier === PlanTier::FREE || $plan->billing_interval === null || $plan->price_amount < 1) {
            throw ApiProblemException::conflict('plan_not_purchasable', 'Choose an active paid plan.');
        }

        if (Subscription::query()->where('user_id', $user->id)->current()->exists()) {
            throw ApiProblemException::conflict('subscription_already_active', 'Changes to an active subscription are not available yet.');
        }

        return response()->json(['data' => $gateway->createCheckout(
            $user,
            $plan,
            $data['payment_method'],
            $data['idempotency_key'],
        )], 201)->header('Cache-Control', 'no-store, private');
    }
}
