<?php

namespace App\Http\Requests\Api\V1\Schedule;

use App\Rules\IsoDateTime;
use App\Services\Schedule\ScheduleAdminService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/** Create (POST) and update (PATCH) of a personal study session. ends_at must be after starts_at (also against the stored value). */
class StudySessionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $merge = [];
        foreach (['title', 'notes'] as $k) {
            if (is_string($this->input($k))) {
                $merge[$k] = trim(strip_tags($this->input($k)));
            }
        }
        $this->merge($merge);
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'min:1', 'max:70'],
            'starts_at' => [$req, new IsoDateTime],
            'ends_at' => [$req, new IsoDateTime],
            'notes' => ['sometimes', 'nullable', 'string', 'max:500'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->has('starts_at') || $v->errors()->has('ends_at')) {
                return;
            }
            $stored = $this->isMethod('POST') ? null
                : $this->user()->studySessions()->where('public_id', (string) $this->route('id'))->first();
            $start = $this->has('starts_at') ? ScheduleAdminService::utc($this->input('starts_at')) : $stored?->starts_at;
            $end = $this->has('ends_at') ? ScheduleAdminService::utc($this->input('ends_at')) : $stored?->ends_at;
            if ($start !== null && $end !== null && ! $end->gt($start)) {
                $v->errors()->add('ends_at', 'The end must be after the start.');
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
