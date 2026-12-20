<?php

namespace App\Http\Controllers\Api\V1\Bundles;

use App\Exceptions\ApiProblemException;
use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\Exam\StudentBundleResource;
use App\Models\ExamBundle;
use App\Services\Bundles\BundleAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Student shop for exam bundles (ADR-023): list, detail, free trial claim, paid purchase (blocked), my grants. */
class BundleController extends Controller
{
    public function __construct(private readonly BundleAccessService $access) {}

    private function published(string $slug): ExamBundle
    {
        return $this->access->shopQuery()->where('slug', $slug)->firstOrFail();
    }

    public function index(Request $request): JsonResponse
    {
        $bundles = $this->access->shopQuery()->orderBy('position')->orderBy('id')->get();
        $this->access->annotate($request->user(), $bundles);
        $bundles = $bundles->filter(fn (ExamBundle $b) => $b->getAttribute('shop')['tests_count'] > 0)->values();

        return response()->json(['data' => $bundles->map(fn ($b) => new StudentBundleResource($b))->all()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        $bundle = $this->published($slug);
        $this->access->annotate($request->user(), collect([$bundle]));

        return response()->json(['data' => (new StudentBundleResource($bundle))->detailed()])->header('Cache-Control', 'no-store, private');
    }

    public function claim(Request $request, string $slug): JsonResponse
    {
        $grant = $this->access->claimTrial($request->user(), $this->published($slug), $request);

        return response()->json(['data' => StudentBundleResource::grant($this->access->myGrants($request->user())->firstWhere('id', $grant->id))], 201)
            ->header('Cache-Control', 'no-store, private');
    }

    public function purchase(Request $request, string $slug): JsonResponse
    {
        $user = $request->user();
        $bundle = $this->published($slug);
        if ($bundle->isTrial()) {
            throw ApiProblemException::conflict('bundle_is_free', 'This bundle is free. Claim it instead.');
        }
        if (! $user->hasVerifiedEmail()) {
            throw new ApiProblemException(403, 'Verify your email before purchasing a bundle.', 'email_verification_required');
        }
        $this->access->assertNotOwned($user, $bundle);

        // No payment provider exists (ADR-006): the paid path stays blocked, exactly like POST /billing/checkout.
        throw new ApiProblemException(503, 'Paid checkout is unavailable until a payment provider is configured.', 'payment_provider_unavailable');
    }

    public function mine(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->access->myGrants($request->user())->map(fn ($g) => StudentBundleResource::grant($g))->all()])
            ->header('Cache-Control', 'no-store, private');
    }
}
