<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ContactStatus;
use App\Enums\OrderStatus;
use App\Enums\PackageStatus;
use App\Enums\PackageType;
use App\Enums\PaymentStatus;
use App\Enums\Role;
use App\Enums\UserStatus;
use App\Models\Faq;
use Illuminate\Validation\Rule;

/** One validated list/filter request for every admin collection; `resource` is set by each route. */
class ListRequest extends AdminRequest
{
    public function rules(): array
    {
        $enum = fn (string $e) => Rule::in(array_column($e::cases(), 'value'));
        $kind = $this->route()?->defaults['resource'] ?? '';

        $common = [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:'.($kind === 'audit' ? 100 : 50)],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
        ];
        $dates = ['from' => ['sometimes', 'nullable', 'date'], 'to' => ['sometimes', 'nullable', 'date', 'after_or_equal:from']];

        return $common + match ($kind) {
            'packages' => [
                'status' => ['sometimes', $enum(PackageStatus::class)],
                'type' => ['sometimes', $enum(PackageType::class)],
                'archived' => ['sometimes', 'in:none,with,only'],
                'featured' => ['sometimes', 'boolean'],
                'sort' => ['sometimes', 'in:display_order,newest,price_asc,price_desc,name'],
            ],
            'users' => $dates + [
                'role' => ['sometimes', $enum(Role::class)],
                'status' => ['sometimes', $enum(UserStatus::class)],
                'verified' => ['sometimes', 'boolean'],
            ],
            'orders' => $dates + [
                'status' => ['sometimes', $enum(OrderStatus::class)],
                'payment_status' => ['sometimes', $enum(PaymentStatus::class)],
                'user_id' => ['sometimes', 'integer', 'min:1'],
            ],
            'payments' => $dates + [
                'status' => ['sometimes', $enum(PaymentStatus::class)],
                'provider' => ['sometimes', 'string', 'max:32'],
                'is_test' => ['sometimes', 'boolean'],
            ],
            'coupons' => [
                'state' => ['sometimes', 'in:active,disabled,scheduled,expired,exhausted'],
                'discount_type' => ['sometimes', 'in:PERCENT,FIXED'],
            ],
            'faqs' => [
                'scope' => ['sometimes', Rule::in(Faq::SCOPES)],
                'is_active' => ['sometimes', 'boolean'],
            ],
            'contact' => $dates + ['status' => ['sometimes', $enum(ContactStatus::class)]],
            'audit' => $dates + [
                'action' => ['sometimes', 'string', 'max:64', 'regex:/^[A-Za-z0-9_.*-]+$/'],
                'actor_id' => ['sometimes', 'integer', 'min:1'],
                'subject_type' => ['sometimes', 'string', 'max:64', 'regex:/^[A-Za-z0-9_]+$/'],
                'subject_id' => ['sometimes', 'integer', 'min:1'],
                'request_id' => ['sometimes', 'string', 'max:36'],
            ],
            default => [],
        };
    }
}
