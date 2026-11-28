<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;

class ForgotPasswordRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        // Format only: never an exists/unique rule (no enumeration).
        return ['email' => ['required', 'string', 'email:rfc', 'max:254']];
    }
}
