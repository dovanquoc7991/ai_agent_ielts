<?php

namespace App\Http\Requests\Api\V1\Exams;

use Illuminate\Foundation\Http\FormRequest;

/** Body with only the writer's `client_id` (resume, media grant). */
class ClientRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return ['client_id' => ['required', 'string', 'regex:/^[A-Za-z0-9-]{8,36}$/']];
    }
}
