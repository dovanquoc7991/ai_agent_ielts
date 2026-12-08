<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class OnboardingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('name'))) {
            $this->merge(['name' => trim(strip_tags($this->input('name')))]);
        }
        if (is_string($this->input('nickname'))) {
            $nickname = trim(strip_tags($this->input('nickname')));
            $this->merge(['nickname' => $nickname === '' ? null : $nickname]);
        }
    }

    public function rules(): array
    {
        $avatarPresent = (bool) ($this->user()->avatar_id || $this->user()->avatar_emoji || $this->user()->avatar_image_path);

        return [
            // "What should we call you?" is stored in `nickname` (2026-12-08). Clients that still send only `name`
            // keep the old behaviour (the answer overwrites the full name); one of the two is required.
            'nickname' => ['required_without:name', 'nullable', 'string', 'max:60'],
            'name' => ['required_without:nickname', 'nullable', 'string', 'min:2', 'max:120'],
            ...ProfileFieldRules::rules(['required'], []),
            'avatar_id' => [$avatarPresent ? 'sometimes' : 'required_without_all:avatar_emoji,avatar_image', 'nullable', 'string', Rule::in(config('onboarding.avatar_presets'))],
            'avatar_emoji' => [$avatarPresent ? 'sometimes' : 'required_without_all:avatar_id,avatar_image', 'nullable', 'string', Rule::in(config('onboarding.avatars'))],
            'avatar_image' => [
                ...($avatarPresent ? ['sometimes', 'nullable'] : ['required_without_all:avatar_id,avatar_emoji']),
                'file', 'mimetypes:image/png,image/jpeg', 'max:2048',
                'dimensions:min_width=64,min_height=64,max_width=2048,max_height=2048',
            ],
        ];
    }

    public function after(): array
    {
        return [
            fn (Validator $validator) => ProfileFieldRules::validateAvatarSelection($this, $this->user(), $validator),
        ];
    }

    /** Only these keys are ever written. */
    public function profileInput(): array
    {
        $data = $this->safe()->only(['name', 'nickname', ...ProfileFieldRules::FIELDS]);
        if (($data['name'] ?? null) === null) {
            unset($data['name']); // the full name is never cleared; it stays as given at sign-up
        }

        return $data;
    }
}
