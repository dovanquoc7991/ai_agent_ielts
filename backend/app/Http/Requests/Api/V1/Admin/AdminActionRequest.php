<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Admin\LogoService;

/** Body-less (or file-only) admin actions: authorization only, plus the logo upload rules. */
class AdminActionRequest extends AdminRequest
{
    public function rules(): array
    {
        return $this->route('logo') === 'upload'
            ? ['logo' => ['required', 'file', 'max:'.LogoService::maxKb()]]
            : [];
    }
}
