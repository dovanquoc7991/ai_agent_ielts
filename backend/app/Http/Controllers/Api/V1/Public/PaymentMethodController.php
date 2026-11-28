<?php

namespace App\Http\Controllers\Api\V1\Public;

use App\Http\Controllers\Controller;
use App\Services\Payments\PaymentProviderRegistry;
use Illuminate\Http\JsonResponse;

class PaymentMethodController extends Controller
{
    /** Only ENABLED providers; the test provider is never listed in production. No instructions or secrets here. */
    public function __invoke(PaymentProviderRegistry $registry): JsonResponse
    {
        $methods = collect($registry->enabled())->map(fn ($p) => [
            'id' => $p->key(),
            'label' => $p->label(),
            'description' => $p->description(),
            'method' => $p->method(),
            'is_test' => $p->isTest(),
        ])->values();

        return response()->json(['data' => $methods])->header('Cache-Control', 'no-store');
    }
}
