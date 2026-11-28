<?php

namespace App\Policies;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;

/** Owner-only access to a user's own records (admins use separate admin endpoints, added later). */
abstract class OwnedResourcePolicy
{
    public function view(User $user, Model $model): bool
    {
        return (int) $model->getAttribute('user_id') === (int) $user->id;
    }

    public function viewAny(User $user): bool
    {
        return true; // lists are always query-scoped to the owner
    }
}
