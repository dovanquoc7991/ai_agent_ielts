<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Body of admin order/payment actions (cancel, refund, fail, confirm note). */
class OrderActionRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['reason']);
    }

    public function rules(): array
    {
        $isRefund = $this->route('action') === 'refund';
        $isFail = $this->route('action') === 'fail';

        return [
            'reason' => [$isFail ? 'required' : 'nullable', 'string', 'min:3', 'max:'.($isFail ? 255 : 500)],
        ] + ($isRefund ? [
            // Minor units. Omitted = full refund. Below the paid amount = partial (refused in Phase 1).
            'amount' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'allow_consumed' => ['sometimes', 'boolean'],
        ] : []);
    }
}
