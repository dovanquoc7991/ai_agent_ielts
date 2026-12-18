<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Admin\AiSettings;
use Illuminate\Validation\Rule;

/** Live model list: optional `provider` (default: the active one). */
class AiSettingsModelsRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['provider' => ['sometimes', 'nullable', Rule::in(app(AiSettings::class)->selectableProviderIds())]];
    }
}
