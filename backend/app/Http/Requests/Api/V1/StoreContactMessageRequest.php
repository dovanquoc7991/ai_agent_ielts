<?php

namespace App\Http\Requests\Api\V1;

use App\Services\Contact\TurnstileVerifier;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreContactMessageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $clean = fn ($v) => is_string($v) ? trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', strip_tags($v))) : $v;
        $phone = $this->input('phone');
        if (is_string($phone)) {
            $collapsed = preg_replace('/\s+/u', ' ', $phone);
            // preg_replace returns null on invalid UTF-8: keep the raw value so the regex rule rejects it.
            $phone = is_string($collapsed) ? trim($collapsed) : $phone;
            $phone = $phone === '' ? null : $phone;
        }
        $this->merge([
            'name' => $clean($this->input('name')),
            'email' => is_string($this->input('email')) ? strtolower(trim($this->input('email'))) : $this->input('email'),
            'phone' => $phone,
            'subject' => $clean($this->input('subject')),
            'message' => $clean($this->input('message')),
        ]);
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'string', 'email', 'max:254'],
            // 8..20 chars of digits/separators, at least 8 of them digits.
            'phone' => ['nullable', 'string', 'regex:/^(?=(?:\D*\d){8})[+0-9 ()\-.]{8,20}$/'],
            'subject' => ['nullable', 'string', 'max:200'],
            'message' => ['required', 'string', 'min:10', 'max:5000'],
            'website' => ['nullable', 'string', 'max:255'], // honeypot
            // ADR-011: required only when a Turnstile secret is configured; honeypot hits skip it (fake success path).
            'turnstile_token' => [Rule::requiredIf(fn () => $this->turnstileApplies()), 'nullable', 'string', 'max:2048'],
        ];
    }

    public function messages(): array
    {
        return [
            'turnstile_token.required' => 'Please complete the robot check.',
        ];
    }

    /** Verify with Cloudflare only after every other rule passed (tokens are single-use; saves the call). */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                if (! $this->turnstileApplies() || $validator->errors()->isNotEmpty()) {
                    return;
                }
                if (! app(TurnstileVerifier::class)->verify((string) $this->input('turnstile_token'), $this->ip())) {
                    $validator->errors()->add('turnstile_token', 'The robot check failed. Please try again.');
                }
            },
        ];
    }

    private function turnstileApplies(): bool
    {
        return blank($this->input('website')) && app(TurnstileVerifier::class)->enabled();
    }
}
