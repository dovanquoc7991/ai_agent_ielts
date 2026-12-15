<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Admin\AiSettings;
use Illuminate\Validation\Rule;

/** Optional `provider`: the saved provider to check (default: the active one). */
class AiSettingsTestRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['provider' => ['sometimes', 'nullable', Rule::in(array_column(app(AiSettings::class)->providerOptions(), 'id'))]];
    }
}
