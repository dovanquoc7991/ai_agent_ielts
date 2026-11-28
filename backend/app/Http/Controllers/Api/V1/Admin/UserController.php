<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\Role;
use App\Enums\UserStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Requests\Api\V1\Admin\UserChangeRequest;
use App\Http\Resources\Api\V1\Admin\AdminUserResource;
use App\Models\User;
use App\Services\Admin\UserAdminService;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class UserController extends Controller
{
    public function __construct(private readonly UserAdminService $users) {}

    public function index(ListRequest $request): AnonymousResourceCollection
    {
        $v = $request->validated();
        $query = User::query()->withCount('orders');

        foreach (['role', 'status'] as $f) {
            if (isset($v[$f])) {
                $query->where($f, $v[$f]);
            }
        }
        if (array_key_exists('verified', $v)) {
            $request->boolean('verified') ? $query->whereNotNull('email_verified_at') : $query->whereNull('email_verified_at');
        }
        if (isset($v['from'])) {
            $query->where('created_at', '>=', $request->date('from')->startOfDay());
        }
        if (isset($v['to'])) {
            $query->where('created_at', '<=', $request->date('to')->endOfDay());
        }
        if ($term = $request->like('q')) {
            $query->where(fn ($q) => $q->where('email', 'like', $term)->orWhere('name', 'like', $term));
        }
        $query->orderByDesc('id');

        return AdminUserResource::collection($query->paginate($request->perPage())->withQueryString());
    }

    public function show(int $id): AdminUserResource
    {
        return (new AdminUserResource(User::query()->withCount('orders')->findOrFail($id)))->detailed();
    }

    /** PATCH /admin/users/{id}/status */
    public function status(UserChangeRequest $request, int $id): AdminUserResource
    {
        $user = $this->users->setStatus(
            $request->user(), User::query()->findOrFail($id), UserStatus::from($request->validated('status')),
            $request->validated('reason'), $request,
        );

        return (new AdminUserResource($user->loadCount('orders')))->detailed();
    }

    /** PATCH /admin/users/{id}/role (re-authenticated with the acting admin's password) */
    public function role(UserChangeRequest $request, int $id): AdminUserResource
    {
        $user = $this->users->setRole(
            $request->user(), User::query()->findOrFail($id), Role::from($request->validated('role')), $request,
        );

        return (new AdminUserResource($user->loadCount('orders')))->detailed();
    }
}
