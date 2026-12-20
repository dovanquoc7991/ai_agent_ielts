<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Admin\AdminActionRequest;
use App\Http\Requests\Api\V1\Admin\BundleGrantRequest;
use App\Http\Requests\Api\V1\Admin\ListRequest;
use App\Http\Resources\Api\V1\Admin\AdminBundleGrantResource;
use App\Models\ExamBundle;
use App\Models\ExamBundleGrant;
use App\Models\User;
use App\Services\Bundles\BundleAdminService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/** Admin grants of a bundle: list, give to a user (source ADMIN), revoke. */
class ExamBundleGrantController extends Controller
{
    public function __construct(private readonly BundleAdminService $bundles) {}

    private function bundle(string $publicId): ExamBundle
    {
        return ExamBundle::query()->where('public_id', $publicId)->firstOrFail();
    }

    public function index(ListRequest $request, string $publicId)
    {
        $bundle = $this->bundle($publicId);

        return AdminBundleGrantResource::collection(
            $this->bundles->grantsQuery($bundle, $request->validated('status'))->orderByDesc('id')->paginate($request->perPage())->withQueryString(),
        );
    }

    public function store(BundleGrantRequest $request, string $publicId): JsonResponse
    {
        $bundle = $this->bundle($publicId);
        $v = $request->validated();
        $user = isset($v['user_id']) ? User::query()->find($v['user_id']) : User::query()->where('email', $v['email'])->first();
        if ($user === null) {
            throw ValidationException::withMessages([isset($v['user_id']) ? 'user_id' : 'email' => ['No user matches.']]);
        }
        $expires = ! empty($v['expires_at']) ? Carbon::parse($v['expires_at'])->utc() : null;
        $grant = $this->bundles->grantTo($bundle, $user, $expires, $request->user(), $request);

        return response()->json(['data' => new AdminBundleGrantResource($grant->load('user:id,name,email'))], 201);
    }

    public function revoke(AdminActionRequest $request, string $id): JsonResponse
    {
        $grant = $this->bundles->revoke(ExamBundleGrant::query()->findOrFail($id), $request->user(), $request);

        return response()->json(['data' => new AdminBundleGrantResource($grant->load('user:id,name,email'))]);
    }
}
