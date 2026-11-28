<?php

namespace App\Http\Requests\Api\V1\Commerce;

use Illuminate\Foundation\Http\FormRequest;

class MergeCartRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'items' => ['present', 'array', 'max:50'],
            'items.*.package_id' => ['required_without:items.*.slug', 'nullable', 'integer', 'min:1'],
            'items.*.slug' => ['required_without:items.*.package_id', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'items.*.quantity' => ['sometimes', 'integer', 'min:1', 'max:1000'],
        ];
    }

    /** @return list<array{package_id: ?int, slug: ?string, quantity: int}> */
    public function entries(): array
    {
        return array_values(array_map(fn ($i) => [
            'package_id' => isset($i['package_id']) ? (int) $i['package_id'] : null,
            'slug' => $i['slug'] ?? null,
            'quantity' => (int) ($i['quantity'] ?? 1),
        ], $this->validated('items')));
    }
}
