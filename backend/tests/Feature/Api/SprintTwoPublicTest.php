<?php

namespace Tests\Feature\Api;

use App\Mail\ContactMessageReceived;
use App\Models\ContactMessage;
use App\Models\Faq;
use App\Models\Package;
use App\Models\WebsiteSetting;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class SprintTwoPublicTest extends TestCase
{
    use RefreshDatabase;

    private function payload(array $o = []): array
    {
        return array_merge(['name' => 'Ann Lee', 'email' => 'ann@example.test', 'message' => 'Hello, I have a question.'], $o);
    }

    public function test_contact_stores_and_queues_mail(): void
    {
        Mail::fake();
        config(['site.support_address' => 'support@example.test']);

        $this->postJson('/api/v1/contact', $this->payload(['name' => '  <b>Ann</b> ', 'subject' => 'Hi']))
            ->assertCreated()->assertExactJson(['message' => 'Thank you. Your message has been received.']);

        $this->assertDatabaseHas('contact_messages', ['name' => 'Ann', 'email' => 'ann@example.test', 'subject' => 'Hi']);
        Mail::assertQueued(ContactMessageReceived::class, fn ($m) => $m->hasTo('support@example.test'));
    }

    public function test_contact_without_address_skips_mail_but_stores(): void
    {
        Mail::fake();
        config(['site.support_address' => null]);

        $this->postJson('/api/v1/contact', $this->payload())->assertCreated();
        $this->assertSame(1, ContactMessage::count());
        Mail::assertNothingQueued();
    }

    public function test_contact_falls_back_to_public_contact_email_setting(): void
    {
        Mail::fake();
        config(['site.support_address' => null]);
        WebsiteSetting::factory()->create(['key' => 'contact_email', 'value' => 'hello@example.test']);

        $this->postJson('/api/v1/contact', $this->payload())->assertCreated();
        Mail::assertQueued(ContactMessageReceived::class, fn ($m) => $m->hasTo('hello@example.test'));
    }

    public function test_contact_validation_envelope(): void
    {
        $this->postJson('/api/v1/contact', ['email' => 'nope', 'message' => 'short'])
            ->assertStatus(422)
            ->assertJsonStructure(['message', 'code', 'errors' => ['name', 'email', 'message'], 'request_id'])
            ->assertJsonPath('code', 'validation_failed');

        $this->postJson('/api/v1/contact', $this->payload(['message' => str_repeat('a', 5001)]))->assertStatus(422);
    }

    public function test_honeypot_returns_success_without_storing(): void
    {
        Mail::fake();
        config(['site.support_address' => 'support@example.test']);

        $this->postJson('/api/v1/contact', $this->payload(['website' => 'http://spam.test']))
            ->assertCreated()->assertExactJson(['message' => 'Thank you. Your message has been received.']);
        $this->assertSame(0, ContactMessage::count());
        Mail::assertNothingQueued();
    }

    public function test_contact_rate_limited_per_ip_and_email(): void
    {
        Mail::fake();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/contact', $this->payload())->assertCreated();
        }
        $this->postJson('/api/v1/contact', $this->payload())
            ->assertStatus(429)->assertJsonPath('code', 'rate_limited')
            ->assertJsonStructure(['message', 'code', 'request_id'])->assertHeader('Retry-After');

        // Different email is a separate bucket.
        $this->postJson('/api/v1/contact', $this->payload(['email' => 'other@example.test']))->assertCreated();
    }

    public function test_faqs_ordered_scoped_and_active_only(): void
    {
        Faq::factory()->create(['question' => 'B?', 'sort_order' => 20]);
        Faq::factory()->create(['question' => 'A?', 'sort_order' => 10]);
        Faq::factory()->create(['question' => 'Hidden?', 'sort_order' => 1, 'is_active' => false]);
        Faq::factory()->create(['question' => 'P?', 'scope' => 'packages', 'sort_order' => 5]);

        $this->getJson('/api/v1/faqs')->assertOk()
            ->assertJsonPath('data.0.question', 'P?')->assertJsonCount(3, 'data');
        $this->getJson('/api/v1/faqs?scope=home')->assertOk()
            ->assertJsonPath('data.0.question', 'A?')->assertJsonPath('data.1.question', 'B?')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/faqs?scope=bogus')->assertStatus(422)->assertJsonPath('code', 'validation_failed');
    }

    public function test_faq_seeder_is_idempotent(): void
    {
        $this->seed(\Database\Seeders\FaqSeeder::class);
        $this->seed(\Database\Seeders\FaqSeeder::class);
        $this->assertSame(6, Faq::count());
    }

    public function test_sitemap_data_and_xml_only_active_packages(): void
    {
        config(['site.frontend_url' => 'https://app.example.test']);
        Package::factory()->active()->create(['slug' => 'live-pack']);
        Package::factory()->draft()->create(['slug' => 'draft-pack']);
        Package::factory()->inactive()->create(['slug' => 'off-pack']);
        Package::factory()->active()->create(['slug' => 'gone-pack'])->delete();

        $this->getJson('/api/v1/sitemap-data')->assertOk()
            ->assertJsonCount(1, 'data.packages')
            ->assertJsonPath('data.packages.0.slug', 'live-pack')
            ->assertJsonStructure(['data' => ['static_routes', 'packages' => [['slug', 'updated_at']]]]);

        $res = $this->get('/sitemap.xml')->assertOk();
        $this->assertStringContainsString('application/xml', $res->headers->get('Content-Type'));
        $this->assertSame([], $res->headers->getCookies());
        $this->assertNull($res->headers->get('Set-Cookie'));
        $this->assertStringContainsString('public', $res->headers->get('Cache-Control'));
        $this->assertStringContainsString('max-age=3600', $res->headers->get('Cache-Control'));
        $body = $res->getContent();
        $this->assertStringContainsString('<loc>https://app.example.test/packages/live-pack</loc>', $body);
        $this->assertStringContainsString('<loc>https://app.example.test/packages</loc>', $body);
        foreach (['draft-pack', 'off-pack', 'gone-pack'] as $slug) {
            $this->assertStringNotContainsString($slug, $body);
        }
    }
}
