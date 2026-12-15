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
            'active_provider' => ['sometimes', 'nullable', Rule::in(array_column($settings->providerOptions(), 'id'))],
            'fallback_provider' => ['sometimes', 'nullable', Rule::in(array_keys(AiSettings::PROVIDERS))],
            'monthly_user_limit' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:100000'],
            'monthly_global_cap' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:10000000'],
            'rate_per_minute' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:600'],
            // Kept below the queue job timeout (exam.writing.ai.job_timeout, 90 s).
            'timeout' => ['sometimes', 'nullable', 'integer', 'min:5', 'max:80'],
            'connect_timeout' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:30'],
            'providers' => ['sometimes', 'array'],
        ];
        foreach (array_keys(AiSettings::PROVIDERS) as $id) {
            $rules["providers.$id"] = ['sometimes', 'array'];
            $rules["providers.$id.api_key"] = ['sometimes', 'nullable', 'string', 'min:8', 'max:256', 'regex:/^[A-Za-z0-9_\-]+$/'];
            $rules["providers.$id.clear_api_key"] = ['sometimes', 'boolean'];
            $rules["providers.$id.model"] = ['sometimes', 'nullable', 'string', 'max:100', 'regex:/^[A-Za-z0-9._\-:\/]+$/'];
            $rules["providers.$id.base_url"] = ['sometimes', 'nullable', 'string', 'max:255', function (string $attribute, mixed $value, \Closure $fail) use ($settings) {
                if ($value !== null && $value !== '' && ($error = $settings->checkBaseUrl((string) $value)) !== null) {
                    $fail("The base URL $error.");
                }
            }];
        }

        return $rules;
    }

    protected function prepareForValidation(): void
    {
        foreach (array_keys(AiSettings::PROVIDERS) as $id) {
            if ($this->input("providers.$id.api_key") === '') {
                $this->request->remove("providers.$id.api_key"); // empty field = keep the stored key
            }
        }
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            $settings = app(AiSettings::class);
            $input = $v->validated();
            $effective = fn (string $name) => array_key_exists($name, $input) ? ($input[$name] ?? $settings->defaultFor($name)) : $settings->get($name);
            $active = $effective('active_provider');
            $fallback = $effective('fallback_provider');

            if ($fallback !== '' && $fallback === $active) {
                $v->errors()->add('fallback_provider', 'The fallback provider must differ from the active provider.');
            }
            if (in_array('openai_compatible', [$active, $fallback], true)) {
                $sent = $input['providers']['openai_compatible'] ?? [];
                $url = array_key_exists('base_url', $sent) ? ($sent['base_url'] ?? '') : $settings->provider('openai_compatible', 'base_url');
                if ($url === '') {
                    $v->errors()->add('providers.openai_compatible.base_url', 'A base URL is required for the OpenAI-compatible provider.');
                }
            }
        });
    }
}
