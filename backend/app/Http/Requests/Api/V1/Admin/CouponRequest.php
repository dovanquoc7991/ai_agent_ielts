<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\DiscountType;
use App\Models\CouponCode;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;

class CouponRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['description']);
        if ($this->has('code') && is_string($this->input('code'))) {
            $this->merge(['code' => strtoupper(trim($this->input('code')))]);
        }
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';
        $id = $this->route('id');

        return [
            'code' => [$req, 'string', 'min:3', 'max:64', 'regex:/^[A-Z0-9][A-Z0-9_-]*$/',
                Rule::unique('coupon_codes', 'code')->ignore($id)], // includes archived (soft-deleted) codes
            'description' => ['sometimes', 'nullable', 'string', 'max:255'],
            'discount_type' => [$req, Rule::enum(DiscountType::class)],
            'discount_value' => [$req, 'integer', 'min:1', 'max:100000000'],
            'max_discount_amount' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'min_order_amount' => ['sometimes', 'nullable', 'integer', 'min:1'],
            // Dates are MySQL TIMESTAMP columns (1970-01-01 to 2038-01-19); limits are UNSIGNED INT columns.
            'starts_at' => ['sometimes', 'nullable', 'date', 'after_or_equal:1970-01-02', 'before:2038-01-19'],
            'ends_at' => ['sometimes', 'nullable', 'date', 'after_or_equal:1970-01-02', 'before:2038-01-19'],
            'usage_limit_total' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:4294967295'],
            'usage_limit_per_user' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:4294967295'],
            'is_active' => ['sometimes', 'boolean'],
            'applies_to_package_ids' => ['sometimes', 'nullable', 'array', 'max:100'],
            'applies_to_package_ids.*' => ['integer', 'distinct', Rule::exists('packages', 'id')],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            $existing = $this->route('id') ? CouponCode::query()->find($this->route('id')) : null;
            $type = $this->input('discount_type', $existing?->discount_type?->value);
            $value = (int) $this->input('discount_value', $existing?->discount_value ?? 0);
            if ($type === 'PERCENT' && ($value < 1 || $value > 100)) {
                $v->errors()->add('discount_value', 'A percent discount must be between 1 and 100.');
            }
            if ($type === 'FIXED' && $this->filled('max_discount_amount')) {
                $v->errors()->add('max_discount_amount', 'max_discount_amount applies to percent coupons only.');
            }
            $starts = $this->has('starts_at') ? $this->input('starts_at') : $existing?->starts_at;
            $ends = $this->has('ends_at') ? $this->input('ends_at') : $existing?->ends_at;
            if ($starts && $ends && strtotime((string) $ends) <= strtotime((string) $starts)) {
                $v->errors()->add('ends_at', 'ends_at must be after starts_at.');
            }
        }];
    }
}
