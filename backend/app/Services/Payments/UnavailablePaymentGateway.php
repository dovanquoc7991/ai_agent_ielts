<?php

namespace App\Services\Payments;

use App\Contracts\Payments\PaymentGateway;
use App\Exceptions\ApiProblemException;
use App\Models\SubscriptionPlan;
use App\Models\User;

class UnavailablePaymentGateway implements PaymentGateway
{
    public function createCheckout(User $user, SubscriptionPlan $plan, string $method, string $idempotencyKey): array
    {
        throw new ApiProblemException(503, 'Paid checkout is unavailable until a payment provider is configured.', 'payment_provider_unavailable');
    }
}
