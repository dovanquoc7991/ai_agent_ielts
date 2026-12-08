<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Admin\SettingDefinitions;
use Illuminate\Validation\Validator;

/**
 * PATCH /admin/settings  { "settings": { key: value, ... } }   (batch, atomic)
 * PUT   /admin/settings/{key}  { "value": ... }
 * Only whitelisted, writable keys are accepted; visibility is never client input.
 */
class SettingsRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $settings = $this->input('settings');
        if ($key = $this->route('key')) {
            $def = SettingDefinitions::find($key);
            abort_if($def === null && ! in_array($key, SettingDefinitions::READ_ONLY, true), 404, 'Setting not found.');
            $settings = [$key => $this->input('value')];
        }
        if (! is_array($settings)) {
            return;
        }
        foreach ($settings as $k => $value) {
            $type = SettingDefinitions::find((string) $k)['type'] ?? null;
            if (is_string($value) && in_array($type, ['string', 'url'], true)) {
                $settings[$k] = trim(strip_tags($value));
            } elseif (is_string($value) && $type === 'text') {
                $settings[$k] = trim(strip_tags($value));
            } elseif (is_array($value) && $type === 'fields') {
                $settings[$k] = array_map(fn ($f) => is_array($f)
                    ? array_map(fn ($x) => is_string($x) ? trim(strip_tags($x)) : $x, $f) : $f, $value);
            }
        }
        $this->merge(['settings' => $settings]);
    }

    public function rules(): array
    {
        $rules = ['settings' => ['required', 'array', 'min:1', 'max:40']];
        $settings = $this->input('settings');
        foreach (is_array($settings) ? array_keys($settings) : [] as $key) {
            $def = SettingDefinitions::find((string) $key);
            if ($def === null || in_array($key, SettingDefinitions::READ_ONLY, true)) {
                $rules["settings.$key"] = ['nullable'];

                continue;
            }
            $rules["settings.$key"] = $def['rules'];
            foreach (SettingDefinitions::nestedRules($key) as $sub => $r) {
                $rules["settings.$key.$sub"] = $r;
            }
        }

        return $rules;
    }

    public function after(): array
    {
        return [function (Validator $v) {
            foreach (array_keys((array) $this->input('settings')) as $key) {
                if (SettingDefinitions::find((string) $key) === null || in_array($key, SettingDefinitions::READ_ONLY, true)) {
                    $v->errors()->add("settings.$key", 'This setting key is unknown or cannot be changed here.');
                }
            }
        }];
    }

    /** @return array<string, mixed> key => normalised value */
    public function values(): array
    {
        $out = [];
        foreach ($this->validated('settings') as $key => $value) {
            $def = SettingDefinitions::find($key);
            $out[$key] = match ($def['type']) {
                'boolean' => filter_var($value, FILTER_VALIDATE_BOOLEAN),
                'number' => $value === null || $value === '' ? null : $value + 0,
                'fields' => array_values(array_map(fn ($f) => ['label' => $f['label'], 'value' => $f['value']], $value ?? [])),
                default => $value ?? $def['default'],
            };
        }

        return $out;
    }
}
