<?php

namespace App\Http\Requests\Api\V1\Schedule;

use App\Rules\IsoDateTime;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Validator;

/** GET /me/schedule?from=&to= : ISO dates, from < to, at most 62 days. */
class ScheduleRangeRequest extends FormRequest
{
    public const MAX_DAYS = 62;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'from' => ['required', new IsoDateTime],
            'to' => ['required', new IsoDateTime, 'after:from'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ($v->errors()->isNotEmpty()) {
                return;
            }
            if ($this->from()->diffInDays($this->to(), true) > self::MAX_DAYS) {
                $v->errors()->add('to', 'The range may not exceed '.self::MAX_DAYS.' days.');
            }
        }];
    }

    /** Instants in the application time zone (UTC), as the database stores them. */
    public function from(): Carbon
    {
        return Carbon::parse($this->input('from'))->setTimezone(config('app.timezone'));
    }

    public function to(): Carbon
    {
        return Carbon::parse($this->input('to'))->setTimezone(config('app.timezone'));
    }
}
