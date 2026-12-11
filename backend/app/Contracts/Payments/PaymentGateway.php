<?php

namespace App\Contracts\Payments;

use App\Models\SubscriptionPlan;
use App\Models\User;

interface PaymentGateway
{
    /** @return array{transaction_id: string, checkout_url: string, expires_at: string} */
    public function createCheckout(User $user, SubscriptionPlan $plan, string $method, string $idempotencyKey): array;
}
