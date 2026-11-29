<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Body-less admin actions: authorization only (the logo upload is validated in SettingsController). */
class AdminActionRequest extends AdminRequest
{
    public function rules(): array
    {
        return [];
    }
}
