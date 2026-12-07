<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Rules\IsoDateTime;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Validator;

/** PUT /admin/exam-sets/{id}/schedule: both keys are required (null clears); end must be after start when both are set. */
class ExamScheduleRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'scheduled_start_at' => ['present', 'nullable', new IsoDateTime],
            'scheduled_end_at' => ['present', 'nullable', new IsoDateTime],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty() || $this->end() === null) {
                return;
            }
            if ($this->start() === null) {
                $v->errors()->add('scheduled_start_at', 'An end time requires a start time.');

                return;
            }
            if ($this->end()->lte($this->start())) {
                $v->errors()->add('scheduled_end_at', 'The end must be after the start.');
            }
        }];
    }

    public function start(): ?Carbon
    {
        return ScheduleAdminService::utc($this->input('scheduled_start_at'));
    }

    public function end(): ?Carbon
    {
        return ScheduleAdminService::utc($this->input('scheduled_end_at'));
    }
}
