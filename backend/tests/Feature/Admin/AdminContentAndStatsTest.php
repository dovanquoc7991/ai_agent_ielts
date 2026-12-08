<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\ContactMessage;
use App\Models\Faq;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Services\Admin\OrderAdminService;
use App\Support\AuditLogger;

class AdminContentAndStatsTest extends AdminTestCase
{
    // ---- FAQ ----

    public function test_faq_crud_with_audit_and_public_reflection(): void
    {
        $url = '/api/v1/admin/faqs';
        $res = $this->asAdmin()->postJson($url, ['question' => 'How do I pay? <script>x</script>', 'answer' => 'By bank transfer.', 'scope' => 'home'])
            ->assertCreated()->assertJsonPath('data.question', 'How do I pay? x')->assertJsonPath('data.sort_order', 1)->assertJsonPath('data.is_active', true);
        $id = $res->json('data.id');
        $this->audit('faq.created', $id);
        $this->postJson($url, ['question' => 'Second?', 'answer' => 'Yes, it is.', 'scope' => 'home'])->assertJsonPath('data.sort_order', 2);

        $this->getJson('/api/v1/faqs?scope=home')->assertJsonCount(2, 'data');
        $this->patchJson("$url/$id", ['answer' => 'Updated answer.', 'is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $log = $this->audit('faq.updated', $id);
        $this->assertSame('By bank transfer.', $log->before['answer']);
        $this->assertSame('Updated answer.', $log->after['answer']);
        $this->getJson('/api/v1/faqs?scope=home')->assertJsonCount(1, 'data'); // inactive hidden publicly

        $this->deleteJson("$url/$id")->assertNoContent();
        $this->assertNull(Faq::find($id));
        $this->assertSame('Updated answer.', $this->audit('faq.deleted', $id)->before['answer']);
        $this->getJson("$url/$id")->assertNotFound();
    }

    public function test_faq_validation_filters_and_reorder(): void
    {
        $url = '/api/v1/admin/faqs';
        $a = Faq::factory()->create(['scope' => 'home', 'sort_order' => 1, 'question' => 'Alpha question?']);
        $b = Faq::factory()->create(['scope' => 'home', 'sort_order' => 2]);
        $c = Faq::factory()->create(['scope' => 'home', 'sort_order' => 3]);
        $p = Faq::factory()->create(['scope' => 'packages', 'sort_order' => 1, 'is_active' => false]);
        $this->asAdmin();

        $this->postJson($url, ['question' => 'x', 'answer' => 'y', 'scope' => 'footer'])->assertStatus(422)->assertJsonValidationErrors(['question', 'answer', 'scope']);
        $this->getJson("$url?scope=packages")->assertJsonCount(1, 'data');
        $this->getJson("$url?is_active=0")->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $p->id);
        $this->getJson("$url?q=Alpha")->assertJsonCount(1, 'data');
        $this->getJson("$url?per_page=2")->assertJsonCount(2, 'data')->assertJsonPath('meta.last_page', 2);
        $this->getJson("$url?scope=nope")->assertStatus(422);

        $this->postJson("$url/reorder", ['scope' => 'home', 'ids' => [$c->id, $a->id, $b->id]])->assertOk()
            ->assertJsonPath('data.0.id', $c->id)->assertJsonPath('data.0.sort_order', 1)->assertJsonPath('data.2.id', $b->id);
        $this->assertSame([$c->id, $a->id, $b->id], array_column($this->getJson('/api/v1/faqs?scope=home')->json('data'), 'id'));
        $log = $this->audit('faq.reordered');
        $this->assertSame([$c->id, $a->id, $b->id], $log->after['order']);

        $this->postJson("$url/reorder", ['scope' => 'home', 'ids' => [$a->id, $p->id]])->assertStatus(422)->assertJsonValidationErrors('ids');
        $this->postJson("$url/reorder", ['ids' => [$a->id, $a->id]])->assertStatus(422);
        $this->postJson("$url/reorder", ['ids' => [999999]])->assertStatus(422);
        $this->postJson("$url/reorder", ['ids' => []])->assertStatus(422);
        $this->assertSame(1, Faq::find($c->id)->sort_order); // failed reorders changed nothing
    }

    // ---- contact messages ----

    public function test_contact_messages_list_show_and_mark_handled(): void
    {
        $url = '/api/v1/admin/contact-messages';
        $m1 = ContactMessage::factory()->create(['name' => 'Zed Reader', 'email' => 'zed@example.test', 'subject' => 'Refund question', 'phone' => '+84 912 345 678']);
        ContactMessage::factory()->create(['status' => 'REPLIED']);
        ContactMessage::factory()->create(['status' => 'SPAM']);
        $this->asAdmin();

        $this->getJson($url)->assertOk()->assertJsonPath('meta.total', 3);
        $this->getJson("$url?status=NEW")->assertJsonCount(1, 'data')->assertJsonPath('data.0.handled', false)->assertJsonPath('data.0.phone', '+84 912 345 678');
        $this->getJson("$url?q=zed@")->assertJsonCount(1, 'data');
        $this->getJson("$url?q=Refund")->assertJsonCount(1, 'data');
        $this->getJson("$url?per_page=2")->assertJsonCount(2, 'data');
        $this->getJson("$url?status=DONE")->assertStatus(422);
        $this->getJson("$url/{$m1->id}")->assertOk()->assertJsonPath('data.email', 'zed@example.test')->assertJsonPath('data.phone', '+84 912 345 678')->assertJsonPath('data.status', 'NEW');

        $this->patchJson("$url/{$m1->id}", ['status' => 'REPLIED'])->assertOk()->assertJsonPath('data.status', 'REPLIED')->assertJsonPath('data.handled', true);
        $log = $this->audit('contact_message.status_changed', $m1->id);
        $this->assertSame('NEW', $log->before['status']);
        $this->assertSame('REPLIED', $log->after['status']);
        $this->patchJson("$url/{$m1->id}", ['status' => 'REPLIED'])->assertOk(); // no duplicate audit
        $this->assertSame(1, AuditLog::where('action', 'contact_message.status_changed')->count());
        $this->patchJson("$url/{$m1->id}", ['status' => 'HANDLED'])->assertStatus(422);
        $this->patchJson("$url/{$m1->id}", ['status' => 'READ', 'message' => 'tampered'])->assertOk();
        $this->assertNotSame('tampered', $m1->fresh()->message);
        $this->getJson("$url/999999")->assertNotFound();
    }

    // ---- audit log ----

    public function test_audit_log_list_is_filterable_paginated_and_read_only(): void
    {
        $url = '/api/v1/admin/audit-logs';
        $this->asAdmin()->postJson('/api/v1/admin/packages', $this->validPackage())->assertCreated();
        $this->postJson('/api/v1/admin/faqs', ['question' => 'Why not?', 'answer' => 'Because.', 'scope' => 'home'])->assertCreated();
        $other = User::factory()->admin()->create();
        AuditLog::factory()->create(['actor_id' => $other->id, 'action' => 'payment.confirmed', 'created_at' => now()->subDays(10)]);

        $this->getJson($url)->assertOk()->assertJsonPath('meta.total', 3)->assertJsonPath('meta.per_page', 25)
            ->assertJsonPath('data.0.action', 'payment.confirmed')->assertJsonPath('data.1.action', 'faq.created')->assertJsonPath('data.1.actor.id', $this->admin->id)
            ->assertJsonStructure(['data' => [['id', 'action', 'actor', 'subject' => ['type', 'id'], 'before', 'after', 'ip_address', 'user_agent', 'request_id', 'created_at']], 'links', 'meta']);
        $this->getJson("$url?action=package.created")->assertJsonCount(1, 'data')->assertJsonPath('data.0.subject.type', 'Package');
        $this->getJson("$url?action=package.*")->assertJsonCount(1, 'data');
        $this->getJson("$url?actor_id={$other->id}")->assertJsonCount(1, 'data');
        $this->getJson("$url?subject_type=Faq")->assertJsonCount(1, 'data');
        $this->getJson("$url?from=".now()->subDay()->toDateString())->assertJsonCount(2, 'data');
        $this->getJson("$url?to=".now()->subDays(5)->toDateString())->assertJsonCount(1, 'data');
        $this->getJson("$url?per_page=2")->assertJsonCount(2, 'data')->assertJsonPath('meta.last_page', 2);
        $this->getJson("$url?per_page=101")->assertStatus(422);
        $this->getJson("$url?action=bad%20action!")->assertStatus(422);
        $id = AuditLog::query()->latest('id')->value('id');
        $this->getJson("$url/$id")->assertOk();

        foreach (['post', 'put', 'patch', 'delete'] as $verb) {
            $this->{$verb.'Json'}($url, [])->assertStatus(405);
            $this->{$verb.'Json'}("$url/$id", [])->assertStatus(405);
        }
        $this->assertSame(3, AuditLog::count() - AuditLog::where('action', 'authz.denied')->count());
    }

    public function test_audit_rows_redact_secrets_and_capture_actor_ip_and_agent(): void
    {
        $subject = Faq::factory()->create();
        AuditLogger::recordFor('test.redaction', $subject, $this->admin, [
            'password' => 'hunter2', 'nested' => ['api_key' => 'abc', 'Authorization' => 'Bearer x', 'ok' => 'visible'], 'session_id' => 'keepme',
        ], ['token' => 't0ken']);
        $row = $this->audit('test.redaction');
        $this->assertSame('[redacted]', $row->after['password']);
        $this->assertSame('[redacted]', $row->after['nested']['api_key']);
        $this->assertSame('[redacted]', $row->after['nested']['Authorization']);
        $this->assertSame('visible', $row->after['nested']['ok']);
        $this->assertSame('[redacted]', $row->before['token']);
        $this->assertStringNotContainsString('hunter2', json_encode($row->toArray()));

        $this->withHeader('User-Agent', 'AdminTest/1.0')->asAdmin()->patchJson('/api/v1/admin/faqs/'.$subject->id, ['answer' => 'New answer text'])->assertOk();
        $log = $this->audit('faq.updated', $subject->id);
        $this->assertSame('AdminTest/1.0', $log->user_agent);
        $this->assertNotNull($log->ip_address);
        $this->assertSame($this->admin->id, $log->actor_id);
    }

    // ---- overview ----

    public function test_overview_stats_revenue_and_pending(): void
    {
        $this->pkg(['status' => 'ACTIVE']);
        $this->pkg(['status' => 'DRAFT']);
        User::factory()->count(2)->create();

        $paid = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 5000])]);
        $this->pay($paid, $this->admin);
        $refunded = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 2000])]);
        $this->pay($refunded, $this->admin);
        app(OrderAdminService::class)->refund($this->admin, $refunded, null, false, 'test');
        $pending = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 700])]);
        $testOrder = $this->providerOrder($this->customer(), $this->pkg(['price_amount' => 99999]));
        $this->pay($testOrder, $this->admin);

        $res = $this->asAdmin()->getJson('/api/v1/admin/overview')->assertOk()
            ->assertJsonPath('data.range', '30d')
            ->assertJsonPath('data.revenue.gross.amount', 7000)
            ->assertJsonPath('data.revenue.refunded.amount', 2000)
            ->assertJsonPath('data.revenue.net.amount', 5000)
            ->assertJsonPath('data.revenue.net.currency', 'USD')
            ->assertJsonPath('data.pending_payments.count', 1)
            ->assertJsonPath('data.pending_payments.amount.amount', 700)
            ->assertJsonPath('data.orders.total', 4)
            ->assertJsonPath('data.orders.by_status.CONFIRMED', 2)
            ->assertJsonPath('data.orders.by_status.REFUNDED', 1)
            ->assertJsonPath('data.orders.by_status.PENDING', 1)
            ->assertJsonPath('data.packages.active', fn ($n) => $n >= 5)
            ->assertJsonPath('data.users.total', fn ($n) => $n >= 6);
        $this->assertLessThanOrEqual(10, count($res->json('data.recent_transactions')));
        $this->assertSame(4, count($res->json('data.recent_transactions')));
    }

    public function test_overview_range_filters_revenue_and_validates_the_param(): void
    {
        $old = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 4000])]);
        $this->pay($old, $this->admin);
        Payment::query()->update(['paid_at' => now()->subDays(45)]);
        Order::query()->update(['created_at' => now()->subDays(45)]);
        $fresh = $this->placeOrder($this->customer(), [$this->pkg(['price_amount' => 1000])]);
        $this->pay($fresh, $this->admin);

        $this->asAdmin()->getJson('/api/v1/admin/overview?range=today')->assertJsonPath('data.revenue.net.amount', 1000)->assertJsonPath('data.orders.total', 1);
        $this->getJson('/api/v1/admin/overview?range=30d')->assertJsonPath('data.revenue.net.amount', 1000);
        $this->getJson('/api/v1/admin/overview?range=all')->assertJsonPath('data.revenue.net.amount', 5000)->assertJsonPath('data.orders.total', 2)->assertJsonPath('data.from', null);
        $this->getJson('/api/v1/admin/overview?range=forever')->assertStatus(422);
    }
}
