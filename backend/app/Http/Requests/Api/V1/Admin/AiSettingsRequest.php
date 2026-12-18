<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Admin\AiSettings;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;

/** Partial update: only the sent fields change; null resets a field to the .env default. */
class AiSettingsRequest extends AdminRequest
{
    public function rules(): array
    {
        $settings = app(AiSettings::class);
        $rules = [
            'enabled' => ['sometimes', 'nullable', 'boolean'],
            'active_provider' => ['sometimes', 'nullable', Rule::in($settings->selectableProviderIds())],
            'monthly_user_limit' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:100000'],
            'monthly_global_cap' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:10000000'],
            'rate_per_minute' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:600'],
            'providers' => ['sometimes', 'array'],
        ];
        foreach (array_keys($settings->catalog()) as $id) {
            $rules["providers.$id"] = ['sometimes', 'array'];
            $rules["providers.$id.model"] = ['sometimes', 'nullable', ...self::modelRules()];
            if ($settings->isCustom($id)) {
                $rules["providers.$id.base_url"] = ['sometimes', 'nullable', 'string', 'max:255', function (string $attribute, mixed $value, \Closure $fail) use ($settings) {
                    if ($value !== null && $value !== '' && ($error = $settings->checkBaseUrl((string) $value)) !== null) {
                        $fail("The base URL $error.");
                    }
                }];
            }
        }

        return $rules;
    }

    /** Any well-formed model id: the catalog and the live list are only suggestions, the vendor rejects unknown ids. */
    public static function modelRules(): array
    {
        return ['string', 'max:100', 'regex:/^[A-Za-z0-9._\-:\/]+$/'];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            $settings = app(AiSettings::class);
            $input = $v->validated();
            $active = array_key_exists('active_provider', $input) ? ($input['active_provider'] ?? $settings->defaultFor('active_provider')) : $settings->get('active_provider');

            if ($active === 'openai_compatible') {
                $sent = $input['providers']['openai_compatible'] ?? [];
                $url = array_key_exists('base_url', $sent) ? ($sent['base_url'] ?? '') : $settings->provider('openai_compatible', 'base_url');
                if ($url === '') {
                    $v->errors()->add('providers.openai_compatible.base_url', 'A base URL is required for the OpenAI-compatible provider.');
                }
            }
        });
    }
}
