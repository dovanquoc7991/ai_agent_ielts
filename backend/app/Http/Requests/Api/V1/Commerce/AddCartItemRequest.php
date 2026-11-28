<?php

namespace App\Http\Requests\Api\V1\Commerce;

use Illuminate\Foundation\Http\FormRequest;

/** Only identifiers and a quantity are accepted; any price/total keys in the body are ignored. */
class AddCartItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'package_id' => ['required_without:slug', 'nullable', 'integer', 'min:1'],
            'slug' => ['required_without:package_id', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'quantity' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ];
    }

    public function quantity(): int
    {
        return (int) $this->input('quantity', 1);
    }
}
