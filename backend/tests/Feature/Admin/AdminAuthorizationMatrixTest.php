<?php

namespace Tests\Feature\Admin;

use App\Models\User;
use Illuminate\Routing\Route as LaravelRoute;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Route;

/**
 * Iterates EVERY route under /api/v1/admin found in the router, so a new admin route that is not protected
 * (or not covered by the group) fails here without anyone having to remember to add a test.
 */
class AdminAuthorizationMatrixTest extends AdminTestCase
{
    /** @return list<array{string, string, LaravelRoute}> [method, uri, route] */
    private function adminRoutes(): array
    {
        $out = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/v1/admin')) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $uri = preg_replace_callback('/\{(\w+)\??\}/', fn ($m) => match ($m[1]) {
                    'publicId', 'wordId', 'setId' => str_repeat('A', 26),
                    'key' => 'site_name',
                    default => '1',
                }, $route->uri());
                $out[] = [$method, '/'.$uri, $route];
            }
        }

        return $out;
    }

    private function hit(string $method, string $uri)
    {
        Cache::flush(); // rate limiters live in the cache: this test makes hundreds of calls

        return $this->json($method, $uri, []);
    }

    public function test_the_router_exposes_the_expected_admin_surface(): void
    {
        $routes = $this->adminRoutes();
        $this->assertGreaterThanOrEqual(45, count($routes), 'matrix would be vacuous');
        $uris = array_map(fn ($r) => $r[0].' '.$r[1], $routes);
        $this->assertContains('GET /api/v1/admin/ping', $uris);
        $this->assertNotContains('GET /api/v1/admin/packages', $uris);
        $this->assertNotContains('GET /api/v1/admin/orders', $uris);
        $this->assertNotContains('GET /api/v1/admin/payments', $uris);
    }

    public function test_every_admin_route_declares_the_full_middleware_stack(): void
    {
        foreach ($this->adminRoutes() as [$method, $uri, $route]) {
            $mw = $route->gatherMiddleware();
            $this->assertContains('auth:sanctum', $mw, "$method $uri lacks auth:sanctum");
            $this->assertContains('account.active', $mw, "$method $uri lacks account.active");
            $this->assertContains('role:ADMIN', $mw, "$method $uri lacks role:ADMIN");
        }
    }

    public function test_guest_gets_401_on_every_admin_route(): void
    {
        foreach ($this->adminRoutes() as [$method, $uri]) {
            $this->hit($method, $uri)->assertStatus(401);
        }
    }

    public function test_customer_gets_403_on_every_admin_route(): void
    {
        $this->actingAs(User::factory()->create());
        foreach ($this->adminRoutes() as [$method, $uri]) {
            $this->hit($method, $uri)->assertStatus(403);
        }
    }

    public function test_suspended_admin_is_blocked_on_every_admin_route(): void
    {
        $this->actingAs(User::factory()->admin()->suspended()->create());
        foreach ($this->adminRoutes() as [$method, $uri]) {
            $this->hit($method, $uri)->assertStatus(403);
        }
    }

    public function test_active_admin_passes_the_gate_on_every_admin_route(): void
    {
        $this->actingAs($this->admin);
        foreach ($this->adminRoutes() as [$method, $uri]) {
            $status = $this->hit($method, $uri)->getStatusCode();
            $this->assertNotContains($status, [401, 403, 405, 419, 429, 500], "$method $uri answered $status for an admin");
        }
    }

    public function test_audit_logs_have_no_write_routes(): void
    {
        foreach ($this->adminRoutes() as [$method, $uri]) {
            if (str_contains($uri, '/audit-logs')) {
                $this->assertSame('GET', $method);
            }
        }
    }
}
