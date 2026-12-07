<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\CourseStatus;
use App\Rules\IsoDateTime;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Validation\Rule;

/** Create/update of a course with its sessions replaced in the same request (max 100). */
class CourseRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title', 'description']);
        if (is_array($this->input('sessions'))) {
            $sessions = $this->input('sessions');
            foreach ($sessions as $i => $row) {
                if (is_array($row) && is_string($row['title'] ?? null)) {
                    $sessions[$i]['title'] = trim(strip_tags($row['title']));
                }
            }
            $this->merge(['sessions' => $sessions]);
        }
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'min:1', 'max:160'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'status' => ['sometimes', Rule::in(array_column(CourseStatus::cases(), 'value'))],
            'sessions' => ['sometimes', 'array', 'max:100'],
            'sessions.*.id' => ['sometimes', 'nullable', 'integer', 'min:1', 'distinct'],
            'sessions.*.title' => ['required', 'string', 'min:1', 'max:160'],
            'sessions.*.starts_at' => ['required', new IsoDateTime],
            'sessions.*.ends_at' => ['required', new IsoDateTime, 'after:sessions.*.starts_at'],
        ];
    }

    /** Validated fields with the session times normalised to the application time zone. */
    public function payload(): array
    {
        $data = $this->validated();
        if (isset($data['sessions'])) {
            $data['sessions'] = array_map(fn (array $s) => [
                'id' => $s['id'] ?? null,
                'title' => $s['title'],
                'starts_at' => ScheduleAdminService::utc($s['starts_at']),
                'ends_at' => ScheduleAdminService::utc($s['ends_at']),
            ], $data['sessions']);
        }

        return $data;
    }
}
