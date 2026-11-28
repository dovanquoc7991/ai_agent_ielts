<?php

namespace App\Http\Requests\Api\V1\Commerce;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

/**
 * The client sends NO prices: items and coupon come from the server cart. `expected_total` is only a stale-price
 * guard (409 price_changed when it differs from the server total). Any other keys (amounts, items) are ignored.
 */
class CheckoutRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            // Optional only when the cart total is 0 (the server then uses the default provider).
            'payment_method' => ['nullable', 'string', 'max:32', 'regex:/^[a-z0-9_-]+$/'],
            'accept_terms' => ['required', 'accepted'],
            'expected_total' => ['nullable', 'array'],
            'expected_total.amount' => ['required_with:expected_total', 'integer', 'min:0'],
            'expected_total.currency' => ['nullable', 'string', 'size:3'],
        ];
    }

    public function messages(): array
    {
        return ['accept_terms.accepted' => 'You must accept the terms to place your order.'];
    }

    /** Idempotency-Key header: 8..100 chars of [A-Za-z0-9_.:-]; null when absent. */
    public function idempotencyKey(): ?string
    {
        $key = $this->header('Idempotency-Key');
        if ($key === null || $key === '') {
            return null;
        }
        if (! is_string($key) || ! preg_match('/^[A-Za-z0-9_.:\-]{8,100}$/', $key)) {
            throw ValidationException::withMessages(['idempotency_key' => ['The Idempotency-Key header must be 8 to 100 characters (letters, digits, "_", ".", ":", "-").']]);
        }

        return $key;
    }
}
