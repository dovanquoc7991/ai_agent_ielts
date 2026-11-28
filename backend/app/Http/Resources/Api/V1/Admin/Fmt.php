<?php

namespace App\Http\Resources\Api\V1\Admin;

class Fmt
{
    public static function money(?int $amount, string $currency): ?array
    {
        return $amount === null ? null : ['amount' => $amount, 'currency' => $currency];
    }

    public static function user(?\App\Models\User $u): ?array
    {
        return $u ? ['id' => $u->id, 'name' => $u->name, 'email' => $u->email] : null;
    }
}
