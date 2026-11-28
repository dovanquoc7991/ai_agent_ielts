<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ContactStatus;
use Illuminate\Validation\Rule;

class ContactStatusRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['status' => ['required', Rule::enum(ContactStatus::class)]];
    }
}
