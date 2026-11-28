<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Enums\OrderStatus;
use App\Enums\PackageStatus;
use App\Enums\PaymentStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\Api\V1\Admin\AdminPaymentResource;
use App\Models\Order;
use App\Models\Package;
use App\Models\Payment;
use App\Models\User;
use App\Models\WebsiteSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OverviewController extends Controller
{
    private const RANGES = ['today', '7d', '30d', '90d', 'all'];

    /**
     * GET /admin/overview?range=today|7d|30d|90d|all (default 30d).
     * Revenue = gross paid minus refunded, minor units, real (non-test) payments only, in the configured currency.
     */
    public function __invoke(Request $request): JsonResponse
    {
        $v = $request->validate(['range' => ['sometimes', 'in:'.implode(',', self::RANGES)]]);
        $range = $v['range'] ?? '30d';
        $from = match ($range) {
            'today' => now()->startOfDay(),
            '7d' => now()->subDays(7),
            '30d' => now()->subDays(30),
            '90d' => now()->subDays(90),
            default => null,
        };
        $in = fn ($q, string $col) => $from ? $q->where($col, '>=', $from) : $q;

        $setting = WebsiteSetting::query()->where('key', 'currency')->value('value');
        $currency = is_string($setting) && preg_match('/^[A-Z]{3}$/', $setting) ? $setting : 'USD';

        $real = fn () => Payment::query()->where('is_test', false)->where('currency', $currency);
        // A refunded payment keeps its paid_at, so gross counts it and `refunded` takes it back out.
        $gross = (int) $in($real()->whereNotNull('paid_at'), 'paid_at')->sum('amount');
        $refunded = (int) $in($real()->where('status', PaymentStatus::REFUNDED->value), 'refunded_at')->sum('amount');

        $byStatus = array_fill_keys(array_column(OrderStatus::cases(), 'value'), 0);
        $in(Order::query(), 'created_at')->selectRaw('status, count(*) as c')->groupBy('status')->pluck('c', 'status')
            ->each(function ($c, $s) use (&$byStatus) {
                $byStatus[$s] = (int) $c;
            });

        $pending = Payment::query()->where('status', PaymentStatus::PENDING->value)->where('currency', $currency);

        return response()->json(['data' => [
            'range' => $range,
            'from' => $from?->toIso8601String(),
            'to' => now()->toIso8601String(),
            'users' => [
                'total' => User::query()->count(),
                'new_in_range' => (int) $in(User::query(), 'created_at')->count(),
            ],
            'packages' => [
                'active' => Package::query()->where('status', PackageStatus::ACTIVE->value)->count(),
                'total' => Package::query()->count(),
            ],
            'orders' => ['total' => array_sum($byStatus), 'by_status' => $byStatus],
            'revenue' => [
                'gross' => ['amount' => $gross, 'currency' => $currency],
                'refunded' => ['amount' => $refunded, 'currency' => $currency],
                'net' => ['amount' => $gross - $refunded, 'currency' => $currency],
            ],
            'pending_payments' => [
                'count' => (clone $pending)->count(),
                'amount' => ['amount' => (int) (clone $pending)->sum('amount'), 'currency' => $currency],
            ],
            'recent_transactions' => AdminPaymentResource::collection(
                Payment::query()->with(['order', 'user'])->orderByDesc('created_at')->orderByDesc('id')->limit(10)->get()
            )->resolve(),
        ]]);
    }
}
