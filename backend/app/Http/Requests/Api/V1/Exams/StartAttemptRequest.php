<?php

namespace App\Http\Requests\Api\V1\Exams;

use App\Services\Exams\AttemptStartService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StartAttemptRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'mode' => ['required', 'string', Rule::in(array_map(fn ($m) => $m->value, AttemptStartService::SUPPORTED_MODES))],
            'client_id' => ['required', 'string', 'regex:/^[A-Za-z0-9-]{8,36}$/'],
            'restart' => ['sometimes', 'boolean'],
        ];
    }

    /** Idempotency-Key header: 8..100 chars of [A-Za-z0-9_.:-] (same rule as checkout); null when absent. */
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
