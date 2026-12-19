<?php

namespace App\Http\Controllers;

use App\Models\HomePageVisit;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class HomeVisitController extends Controller
{
    private function buildThirtyDaySeries(User $user): array
    {
        $today = Carbon::today();
        $startDate = $today->copy()->subDays(29);

        $visits = HomePageVisit::query()
            ->where('user_id', $user->id)
            ->whereBetween('visit_date', [$startDate->toDateString(), $today->toDateString()])
            ->get()
            ->keyBy(fn (HomePageVisit $visit) => $visit->visit_date->toDateString());

        $series = [];

        for ($i = 29; $i >= 0; $i--) {
            $date = $today->copy()->subDays($i)->toDateString();

            $series[] = [
                'date' => $date,
                'count' => (int) ($visits[$date]->visit_count ?? 0),
            ];
        }

        return $series;
    }

    public function index(Request $request)
    {
        $user = $request->user() ?? Auth::user();

        if (!$user) {
            return response()->json([
                'series' => [],
                'total_visits' => 0,
                'today_visits' => 0,
            ]);
        }

        $series = $this->buildThirtyDaySeries($user);

        $totalVisits = (int) HomePageVisit::query()
            ->where('user_id', $user->id)
            ->sum('visit_count');

        return response()->json([
            'series' => $series,
            'total_visits' => $totalVisits,
            'today_visits' => (int) ($series[count($series) - 1]['count'] ?? 0),
        ]);
    }

    public function adminUserIndex(Request $request, User $user)
    {
        $actor = $request->user() ?? Auth::user();

        if (!$actor || $actor->role !== 'admin') {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $series = $this->buildThirtyDaySeries($user);
        $totalVisits = (int) HomePageVisit::query()
            ->where('user_id', $user->id)
            ->sum('visit_count');

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => trim(($user->firstName ?? '') . ' ' . ($user->lastName ?? '')) ?: ($user->email ?? 'Unknown user'),
                'email' => $user->email,
                'role' => $user->role,
            ],
            'series' => $series,
            'total_visits' => $totalVisits,
            'today_visits' => (int) ($series[count($series) - 1]['count'] ?? 0),
        ]);
    }

    public function adminIndex(Request $request)
    {
        $user = $request->user() ?? Auth::user();

        if (!$user || $user->role !== 'admin') {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $today = Carbon::today()->toDateString();
        $startDate = Carbon::today()->subDays(29)->toDateString();

        $users = User::query()
            ->leftJoin('home_page_visits as hpv', 'users.id', '=', 'hpv.user_id')
            ->select([
                'users.id',
                'users.firstName',
                'users.lastName',
                'users.email',
                'users.role',
            ])
            ->selectRaw('COALESCE(SUM(hpv.visit_count), 0) as total_visits')
            ->selectRaw('COALESCE(SUM(CASE WHEN hpv.visit_date = ? THEN hpv.visit_count ELSE 0 END), 0) as today_visits', [$today])
            ->selectRaw('COALESCE(SUM(CASE WHEN hpv.visit_date BETWEEN ? AND ? THEN hpv.visit_count ELSE 0 END), 0) as month_visits', [$startDate, $today])
            ->selectRaw('MAX(hpv.visit_date) as last_visit_date')
            ->groupBy('users.id', 'users.firstName', 'users.lastName', 'users.email', 'users.role')
            ->orderByDesc('total_visits')
            ->orderBy('users.firstName')
            ->get()
            ->map(fn ($row) => [
                'id' => (int) $row->id,
                'name' => trim(($row->firstName ?? '') . ' ' . ($row->lastName ?? '')) ?: ($row->email ?? 'Unknown user'),
                'email' => (string) $row->email,
                'role' => (string) $row->role,
                'total_visits' => (int) $row->total_visits,
                'today_visits' => (int) $row->today_visits,
                'month_visits' => (int) $row->month_visits,
                'last_visit_date' => $row->last_visit_date,
            ]);

        return response()->json([
            'summary' => [
                'users_count' => $users->count(),
                'total_visits' => $users->sum('total_visits'),
                'today_visits' => $users->sum('today_visits'),
                'month_visits' => $users->sum('month_visits'),
            ],
            'users' => $users,
        ]);
    }
}
