<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Admin\AiSettings;
use Illuminate\Validation\Rule;

/** Playground: optional `provider` (default: the active one), optional `model` (validated like the settings), required `prompt`. */
class AiSettingsTestRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'provider' => ['sometimes', 'nullable', Rule::in(app(AiSettings::class)->selectableProviderIds())],
            'model' => ['sometimes', 'nullable', ...AiSettingsRequest::modelRules()],
            'prompt' => ['required', 'string', 'max:2000'],
        ];
    }
}
