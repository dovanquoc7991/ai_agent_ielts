<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\OrderResource;
use App\Services\Orders\OrderService;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    /** POST /account/orders/{id}/cancel: own PENDING orders only; idempotent; 409 once paid/refunded. */
    public function cancel(Request $request, OrderService $orders, string $publicId): OrderResource
    {
        return (new OrderResource($orders->cancelOwn($request->user(), $publicId, $request)))->detailed();
    }
}
