<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\DurationUnit;
use App\Enums\PackageStatus;
use App\Enums\PackageType;
use App\Enums\PlanTier;
use App\Models\Package;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;

/**
 * Create (POST) and partial update (PATCH) of a package. Currency is NOT client input (website setting). Only
 * subscriptions are sold (ADR-018): `type` accepts MONTHLY or YEARLY and a subscription needs a PLUS or PREMIUM `tier`.
 * Legacy TEST_QUANTITY / HYBRID packages can still be edited (e.g. deactivated) as long as `type` is not sent as one.
 */
class PackageRequest extends AdminRequest
{
    public const FIELDS = [
        'slug', 'name', 'short_description', 'description', 'type', 'tier', 'price_amount', 'original_price_amount',
        'tests_total', 'unlimited_tests', 'validity_value', 'validity_unit', 'expires_with_duration',
        'usage_restrictions', 'status', 'is_featured', 'display_order', 'max_quantity_per_order',
        'meta_title', 'meta_description',
    ];

    protected function prepareForValidation(): void
    {
        $this->stripTags(['name', 'short_description', 'description', 'usage_restrictions', 'meta_title', 'meta_description']);
        if ($this->has('slug') && is_string($this->input('slug'))) {
            $this->merge(['slug' => strtolower(trim($this->input('slug')))]);
        }
    }

    private function existing(): ?Package
    {
        return $this->route('id') ? Package::withTrashed()->find($this->route('id')) : null;
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';
        $existing = $this->existing();

        return [
            'name' => [$req, 'string', 'min:2', 'max:160'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('packages', 'slug')->ignore($existing?->id)],
            'short_description' => [$req, 'string', 'min:2', 'max:300'],
            'description' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'type' => [$req, Rule::enum(PackageType::class)->only([PackageType::MONTHLY, PackageType::YEARLY])],
            'tier' => [$req, Rule::enum(PlanTier::class)->only([PlanTier::PLUS, PlanTier::PREMIUM])],
            'price_amount' => [$req, 'integer', 'min:0', 'max:100000000'],
            'original_price_amount' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100000000'],
            'tests_total' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100000'],
            'unlimited_tests' => ['sometimes', 'boolean'],
            'validity_value' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:65535'],
            'validity_unit' => ['sometimes', 'nullable', Rule::enum(DurationUnit::class)],
            'expires_with_duration' => ['sometimes', 'boolean'],
            'usage_restrictions' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'status' => ['sometimes', Rule::enum(PackageStatus::class)],
            'is_featured' => ['sometimes', 'boolean'],
            'display_order' => ['sometimes', 'integer', 'min:-100000', 'max:100000'],
            'max_quantity_per_order' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'meta_title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'meta_description' => ['sometimes', 'nullable', 'string', 'max:255'],
            'features' => ['sometimes', 'array', 'max:30'],
            'features.*.label' => ['required', 'string', 'min:1', 'max:200'],
            // `trial_*` keys are reserved for legacy free-trial rows, which never confer a plan (ADR-018).
            'features.*.feature_key' => ['nullable', 'string', 'max:48', 'regex:/^[a-z0-9_*]+$/', 'not_regex:/^trial_/'],
            'features.*.is_highlight' => ['sometimes', 'boolean'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            $merged = array_merge($this->existing()?->only(self::FIELDS) ?? [], $this->only(self::FIELDS));
            foreach ($merged as $k => $val) {
                if ($val instanceof \BackedEnum) {
                    $merged[$k] = $val->value;
                }
            }
            foreach ($this->consistencyErrors($merged) as $field => $msg) {
                $v->errors()->add($field, $msg);
            }
        }];
    }

    /**
     * Type-dependent consistency of the MERGED state (existing + input).
     *
     * @return array<string, string>
     */
    public function consistencyErrors(array $m): array
    {
        $e = [];
        $type = $m['type'] ?? null;
        $unlimited = (bool) ($m['unlimited_tests'] ?? false);
        $tests = $m['tests_total'] ?? null;
        $vv = $m['validity_value'] ?? null;
        $vu = $m['validity_unit'] ?? null;
        $price = (int) ($m['price_amount'] ?? 0);

        if ($unlimited && $tests !== null) {
            $e['tests_total'] = 'tests_total must be empty when unlimited_tests is true.';
        }
        if (($vv === null) !== ($vu === null)) {
            $e['validity_value'] = 'validity_value and validity_unit must be set together.';
        }
        // Entitlement dates are MySQL TIMESTAMP columns (limit 2038-01-19); keep validities well below that.
        $maxValidity = ['DAY' => 3650, 'MONTH' => 120, 'YEAR' => 10][is_string($vu) ? $vu : ''] ?? null;
        if ($vv !== null && $maxValidity !== null && (int) $vv > $maxValidity) {
            $e['validity_value'] = "validity_value can be at most {$maxValidity} for the {$vu} unit.";
        }
        if (($m['status'] ?? 'DRAFT') === 'ACTIVE' && $price < 1) {
            $e['price_amount'] = 'An ACTIVE package needs a price above 0.';
        }
        if (($m['original_price_amount'] ?? null) !== null && (int) $m['original_price_amount'] <= $price) {
            $e['original_price_amount'] = 'original_price_amount must be greater than price_amount.';
        }

        if (($m['tier'] ?? null) !== null && ! in_array($type, ['MONTHLY', 'YEARLY'], true)) {
            // A tier on a credit or hybrid package would grant a plan with no end (ADR-018: subscriptions only).
            $e['tier'] = 'Only subscription packages (MONTHLY or YEARLY) can have a tier.';
        }

        switch ($type) {
            case 'TEST_QUANTITY':
                if (! $unlimited && $tests === null) {
                    $e['tests_total'] = 'A quantity package needs tests_total or unlimited_tests.';
                }
                break;
            case 'MONTHLY':
            case 'YEARLY':
                if (($m['tier'] ?? null) === null) {
                    $e['tier'] = 'A subscription package needs a tier (PLUS or PREMIUM).';
                }
                $unit = $type === 'MONTHLY' ? 'MONTH' : 'YEAR';
                if ($vv === null) {
                    $e['validity_value'] = 'A subscription package needs a validity.';
                } elseif ($vu !== $unit) {
                    $e['validity_unit'] = "{$type} packages must use the {$unit} unit.";
                }
                if ($tests !== null) {
                    $e['tests_total'] = 'Subscription packages have unlimited tests; leave tests_total empty.';
                }
                if ((int) ($m['max_quantity_per_order'] ?? 1) !== 1) {
                    $e['max_quantity_per_order'] = 'Subscriptions are capped at 1 per order.';
                }
                break;
            case 'HYBRID':
                if ($vv === null) {
                    $e['validity_value'] = 'A hybrid package needs a validity.';
                }
                if (! $unlimited && $tests === null) {
                    $e['tests_total'] = 'A hybrid package needs tests_total or unlimited_tests.';
                }
                break;
        }

        return $e;
    }
}
