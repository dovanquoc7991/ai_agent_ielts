<?php

namespace App\Http\Requests\Api\V1;

use App\Enums\DurationUnit;
use App\Enums\PackageType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ListPackagesRequest extends FormRequest
{
    public const SORTS = ['display_order', 'price_asc', 'price_desc', 'popularity', 'newest'];

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $testsMax = ['sometimes', 'integer', 'min:0', 'max:100000'];
        if ($this->has('tests_min')) {
            $testsMax[] = 'gte:tests_min';
        }

        return [
            'type' => ['sometimes', Rule::enum(PackageType::class)],
            'validity_unit' => ['sometimes', Rule::enum(DurationUnit::class)],
            'validity_value' => ['sometimes', 'integer', 'min:1', 'max:65535'],
            'unlimited' => ['sometimes', 'boolean'],
            'tests_min' => ['sometimes', 'integer', 'min:0', 'max:100000'],
            'tests_max' => $testsMax,
            'featured' => ['sometimes', 'boolean'],
            'q' => ['sometimes', 'string', 'max:100'],
            'sort' => ['sometimes', Rule::in(self::SORTS)],
            'page' => ['sometimes', 'integer', 'min:1', 'max:100000'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:50'],
        ];
    }
}
