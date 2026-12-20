<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\BundleStatus;
use Illuminate\Validation\Rule;

/** Create (POST) and update (PUT/PATCH) of an exam bundle. */
class BundleRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title_en', 'title_vi', 'description_en', 'description_vi']);
    }

    public function rules(): array
    {
        $create = $this->isMethod('POST');
        $req = $create ? 'required' : 'sometimes';

        return [
            'title_en' => [$req, 'string', 'min:3', 'max:190'],
            'title_vi' => ['sometimes', 'nullable', 'string', 'max:190'],
            'description_en' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'description_vi' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'price_amount' => [$req, 'integer', 'min:0', 'max:4000000000'],
            'currency' => [$req, Rule::in(['USD', 'VND'])],
            'validity_days' => [$req, 'integer', 'min:1', 'max:3650'],
            'position' => ['sometimes', 'integer', 'min:0', 'max:1000000'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'status' => $create ? ['prohibited'] : ['sometimes', Rule::enum(BundleStatus::class)],
            'exam_set_ids' => $create ? ['sometimes', 'array', 'max:200'] : ['prohibited'],
            'exam_set_ids.*' => ['string', 'size:26'],
        ];
    }
}
