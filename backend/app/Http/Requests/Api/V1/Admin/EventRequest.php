<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\EventStatus;
use App\Models\Event;
use App\Rules\IsoDateTime;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** Create (POST) and update (PATCH/PUT) of events. ends_at must not precede starts_at (also against the stored value). */
class EventRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title', 'description']);
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'min:1', 'max:160'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'starts_at' => [$req, new IsoDateTime],
            'ends_at' => ['sometimes', 'nullable', new IsoDateTime],
            'all_day' => ['sometimes', 'boolean'],
            'status' => ['sometimes', Rule::in(array_column(EventStatus::cases(), 'value'))],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->has('starts_at') || $v->errors()->has('ends_at')) {
                return;
            }
            $event = $this->isMethod('POST') ? null : Event::query()->where('public_id', (string) $this->route('publicId'))->first();
            $start = $this->has('starts_at') ? ScheduleAdminService::utc($this->input('starts_at')) : $event?->starts_at;
            $end = $this->has('ends_at') ? ScheduleAdminService::utc($this->input('ends_at')) : $event?->ends_at;
            if ($start !== null && $end !== null && $end->lt($start)) {
                $v->errors()->add('ends_at', 'The end must not be before the start.');
            }
        }];
    }

    /** Validated fields with the date-times normalised to the application time zone. */
    public function payload(): array
    {
        $data = $this->validated();
        foreach (['starts_at', 'ends_at'] as $k) {
            if (array_key_exists($k, $data)) {
                $data[$k] = ScheduleAdminService::utc($data[$k]);
            }
        }

        return $data;
    }
}
