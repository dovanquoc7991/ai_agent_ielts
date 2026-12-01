<?php

namespace App\Http\Requests\Api\V1;

use App\Enums\CurrentLevel;
use App\Enums\Gender;
use App\Enums\StudyPurpose;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** Validation of the onboarding profile fields (ADR-014), shared by POST /me/onboarding and PATCH /me. */
class ProfileFieldRules
{
    /** The only profile columns ever written from these requests. */
    public const FIELDS = ['date_of_birth', 'gender', 'avatar_emoji', 'avatar_id', 'target_band', 'exam_date', 'study_purpose', 'current_level'];

    /** Fields the survey requires; they cannot be cleared once onboarding is complete. */
    public const REQUIRED = ['date_of_birth', 'target_band', 'study_purpose', 'current_level'];

    /**
     * @param  list<string>  $presence  leading rules of the survey-required fields: ['required'] (onboarding), or for
     *                                  PATCH ['sometimes', 'required'] once onboarded / ['sometimes', 'nullable'] before
     * @param  list<string>  $optionalPresence  leading rules of gender and exam_date: [] or ['sometimes'] (PATCH)
     */
    public static function rules(array $presence, array $optionalPresence): array
    {
        $today = today();

        return [
            // Age 10..100 inclusive on today's date (app timezone).
            'date_of_birth' => [...$presence, 'date_format:Y-m-d',
                'before_or_equal:'.$today->copy()->subYears(10)->toDateString(),
                'after:'.$today->copy()->subYears(101)->toDateString()],
            'gender' => [...$optionalPresence, 'nullable', Rule::enum(Gender::class)],
            'avatar_emoji' => [...$optionalPresence, 'nullable', 'string', Rule::in(config('onboarding.avatars'))],
            'avatar_id' => [...$optionalPresence, 'nullable', 'string', Rule::in(config('onboarding.avatar_presets'))],
            'target_band' => [...$presence, 'numeric', 'regex:/^\d(\.\d)?$/', 'between:4,9', 'multiple_of:0.5'],
            'exam_date' => [...$optionalPresence, 'nullable', 'date_format:Y-m-d',
                'after_or_equal:'.$today->toDateString(),
                'before_or_equal:'.$today->copy()->addYears(3)->toDateString()],
            'study_purpose' => [...$presence, Rule::enum(StudyPurpose::class)],
            'current_level' => [...$presence, Rule::enum(CurrentLevel::class)],
        ];
    }

    public static function hasAvatarSelection(Request $request, User $user): bool
    {
        if ($request->hasFile('avatar_image')) {
            return true;
        }

        if ($request->exists('avatar_id') || $request->exists('avatar_emoji')) {
            return filled($request->input('avatar_id')) || filled($request->input('avatar_emoji'));
        }

        return filled($user->avatar_id) || filled($user->avatar_emoji) || filled($user->avatar_image_path);
    }

    public static function validateAvatarSelection(Request $request, User $user, Validator $validator): void
    {
        if ($validator->errors()->isNotEmpty() || self::hasAvatarSelection($request, $user)) {
            return;
        }

        $field = $request->exists('avatar_id') ? 'avatar_id' : 'avatar_emoji';
        $validator->errors()->add($field, __('validation.required', ['attribute' => 'avatar']));
    }
}
