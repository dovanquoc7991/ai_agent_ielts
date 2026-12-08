<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdateProfileRequest extends FormRequest
{
    public const STUDY_GOALS = ['daily_study_minutes', 'weekly_study_minutes', 'monthly_study_minutes'];

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $data = [];
        if (is_string($this->input('name'))) {
            $data['name'] = trim(strip_tags($this->input('name')));
        }
        if (is_string($this->input('nickname'))) {
            // Same cleaning as `name`; an empty nickname clears it.
            $nickname = trim(strip_tags($this->input('nickname')));
            $data['nickname'] = $nickname === '' ? null : $nickname;
        }
        if (is_string($this->input('email'))) {
            $data['email'] = mb_strtolower(trim($this->input('email')));
        }
        if (is_string($this->input('phone'))) {
            $data['phone'] = trim($this->input('phone')) ?: null;
        }
        $this->merge($data);
    }

    public function emailChanged(): bool
    {
        return $this->has('email') && $this->input('email') !== $this->user()->email;
    }

    public function rules(): array
    {
        // Survey-required profile fields cannot be cleared once onboarding is complete (ADR-014).
        $presence = $this->user()->isOnboarded() ? ['sometimes', 'required'] : ['sometimes', 'nullable'];

        return [
            'name' => ['sometimes', 'required', 'string', 'min:2', 'max:120'],
            'nickname' => ['sometimes', 'nullable', 'string', 'max:60'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:32', 'regex:/^[0-9+()\-\s.]{6,32}$/'],
            'locale' => ['sometimes', 'nullable', 'string', 'max:8', 'regex:/^[a-z]{2}(-[A-Z]{2})?$/'],
            'email' => ['sometimes', 'required', 'string', 'email:rfc', 'max:254', Rule::unique('users', 'email')->ignore($this->user()->id)],
            // Changing the email is sensitive: re-authenticate with the password.
            'current_password' => [Rule::requiredIf(fn () => $this->emailChanged()), 'nullable', 'string', 'max:255'],
            ...ProfileFieldRules::rules($presence, ['sometimes']),
            'daily_study_minutes' => ['sometimes', 'nullable', 'integer', 'between:5,720'],
            'weekly_study_minutes' => ['sometimes', 'nullable', 'integer', 'between:5,5040'],
            'monthly_study_minutes' => ['sometimes', 'nullable', 'integer', 'between:5,21600'],
            'avatar_image' => [
                'sometimes', 'nullable', 'file', 'mimetypes:image/png,image/jpeg', 'max:2048',
                'dimensions:min_width=64,min_height=64,max_width=2048,max_height=2048',
            ],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                if ($this->user()->isOnboarded()) {
                    ProfileFieldRules::validateAvatarSelection($this, $this->user(), $validator);
                }
                $this->validateStudyGoalOrder($validator);
            },
        ];
    }

    /** Study goals must not shrink with a longer period (weekly >= daily, monthly >= weekly), after merging stored values. */
    private function validateStudyGoalOrder(Validator $validator): void
    {
        if ($validator->errors()->hasAny(self::STUDY_GOALS)) {
            return;
        }

        $user = $this->user();
        $value = fn (string $field) => $this->exists($field) ? $this->input($field) : $user->{$field};

        foreach ([['daily_study_minutes', 'weekly_study_minutes'], ['weekly_study_minutes', 'monthly_study_minutes']] as [$shorter, $longer]) {
            $low = $value($shorter);
            $high = $value($longer);
            if ($low !== null && $high !== null && (int) $high < (int) $low) {
                // Blame the field the client actually sent.
                $field = $this->exists($longer) ? $longer : $shorter;
                $validator->errors()->add($field, $field === $longer
                    ? "The {$this->label($longer)} must be at least the {$this->label($shorter)}."
                    : "The {$this->label($shorter)} must not exceed the {$this->label($longer)}.");
            }
        }
    }

    private function label(string $field): string
    {
        return str_replace('_', ' ', $field);
    }
}
