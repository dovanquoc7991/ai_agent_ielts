<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Body of add-items and reorder: ULIDs of exam sets. */
class BundleItemsRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'exam_set_ids' => ['required', 'array', 'min:1', 'max:200'],
            'exam_set_ids.*' => ['required', 'string', 'size:26', 'distinct'],
        ];
    }
}
