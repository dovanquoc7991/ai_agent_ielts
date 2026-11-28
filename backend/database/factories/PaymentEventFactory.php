<?php

namespace Database\Factories;

use App\Models\PaymentEvent;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<PaymentEvent>
 */
class PaymentEventFactory extends Factory
{
    public function definition(): array
    {
        return [
            'provider' => 'test',
            'event_id' => (string) Str::ulid(),
            'type' => 'payment.succeeded',
            'payload' => [],
            'signature_valid' => true,
        ];
    }
}
