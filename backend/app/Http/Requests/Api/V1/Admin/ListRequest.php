<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\AttemptStatus;
use App\Enums\BundleStatus;
use App\Enums\ContactStatus;
use App\Enums\ContentStatus;
use App\Enums\CourseStatus;
use App\Enums\EventStatus;
use App\Enums\ExamMode;
use App\Enums\MediaKind;
use App\Enums\MediaStatus;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\Role;
use App\Enums\ScheduleKind;
use App\Enums\Skill;
use App\Enums\UserStatus;
use App\Models\Faq;
use Illuminate\Validation\Rule;

/** One validated list/filter request for every admin collection; `resource` is set by each route. */
class ListRequest extends AdminRequest
{
    public function rules(): array
    {
        $enum = fn (string $e) => Rule::in(array_column($e::cases(), 'value'));
        $kind = $this->route()?->defaults['resource'] ?? '';

        $common = [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:'.($kind === 'audit' ? 100 : 50)],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
        ];
        $dates = ['from' => ['sometimes', 'nullable', 'date'], 'to' => ['sometimes', 'nullable', 'date', 'after_or_equal:from']];

        return $common + match ($kind) {
            'users' => $dates + [
                'role' => ['sometimes', $enum(Role::class)],
                'status' => ['sometimes', $enum(UserStatus::class)],
                'verified' => ['sometimes', 'boolean'],
            ],
            'faqs' => [
                'scope' => ['sometimes', Rule::in(Faq::SCOPES)],
                'is_active' => ['sometimes', 'boolean'],
            ],
            'events' => $dates + ['status' => ['sometimes', $enum(EventStatus::class)]],
            'courses' => ['status' => ['sometimes', $enum(CourseStatus::class)]],
            'schedule' => [
                'type' => ['sometimes', $enum(ScheduleKind::class)],
                'status' => ['sometimes', 'string', 'max:16'],
            ],
            'passages' => [
                'skill' => ['sometimes', Rule::in([Skill::READING->value, Skill::LISTENING->value])],
                'module' => ['sometimes', $enum(Module::class)],
                'status' => ['sometimes', $enum(ContentStatus::class)],
                'latest_only' => ['sometimes', 'boolean'],
            ],
            'question_groups' => [
                'skill' => ['sometimes', $enum(Skill::class)],
                'question_type' => ['sometimes', $enum(QuestionType::class)],
                'module' => ['sometimes', $enum(Module::class)],
                'status' => ['sometimes', $enum(ContentStatus::class)],
                'passage_id' => ['sometimes', 'string', 'size:26'],
                'latest_only' => ['sometimes', 'boolean'],
            ],
            'media' => [
                'kind' => ['sometimes', $enum(MediaKind::class)],
                'status' => ['sometimes', $enum(MediaStatus::class)],
            ],
            'exam_bundles' => ['status' => ['sometimes', $enum(BundleStatus::class)]],
            'exam_bundle_grants' => ['status' => ['sometimes', Rule::in(['ACTIVE', 'EXPIRED', 'REVOKED'])]],
            'exam_sets' => [
                'part_number' => ['sometimes', 'integer', 'min:1', 'max:4'],
                'sale_only' => ['sometimes', 'boolean'],
                'bundle_id' => ['sometimes', 'string', 'size:26'],
                'in_bundle' => ['sometimes', 'boolean'],
                'status' => ['sometimes', $enum(PublicationStatus::class)],
                'kind' => ['sometimes', $enum(ExamMode::class)],
                'skill' => ['sometimes', $enum(Skill::class)],
                'module' => ['sometimes', $enum(Module::class)],
            ],
            'exam_parts' => [
                'skill' => ['sometimes', Rule::in([Skill::READING->value, Skill::LISTENING->value])],
                'module' => ['sometimes', $enum(Module::class)],
                'status' => ['sometimes', $enum(PublicationStatus::class)],
                'part_number' => ['sometimes', 'integer', 'min:1', 'max:4'],
                'composable' => ['sometimes', 'boolean'],
            ],
            'exam_attempts' => [
                'status' => ['sometimes', $enum(AttemptStatus::class)],
                'mode' => ['sometimes', $enum(ExamMode::class)],
                'version' => ['sometimes', 'integer', 'min:1'],
            ],
            'spell_pool' => [
                'category' => ['sometimes', Rule::in(['NAME', 'STREET', 'TOWN', 'POSTCODE_PATTERN', 'PHONE_FORMAT', 'EMAIL_DOMAIN'])],
                'enabled' => ['sometimes', 'boolean'],
            ],
            'contact' => $dates + ['status' => ['sometimes', $enum(ContactStatus::class)]],
            'audit' => $dates + [
                'action' => ['sometimes', 'string', 'max:64', 'regex:/^[A-Za-z0-9_.*-]+$/'],
                'actor_id' => ['sometimes', 'integer', 'min:1'],
                'subject_type' => ['sometimes', 'string', 'max:64', 'regex:/^[A-Za-z0-9_]+$/'],
                'subject_id' => ['sometimes', 'integer', 'min:1'],
                'request_id' => ['sometimes', 'string', 'max:36'],
            ],
            default => [],
        };
    }
}
