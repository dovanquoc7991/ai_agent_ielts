<?php

namespace Tests\Feature\Api;

use App\Mail\ContactMessageReceived;
use App\Models\ContactMessage;
use App\Services\Contact\TurnstileVerifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ContactPhoneAndTurnstileTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/contact';

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        config(['services.turnstile.secret' => null]);
    }

    private function payload(array $o = []): array
    {
        return array_merge(['name' => 'Ann Lee', 'email' => 'ann@example.test', 'message' => 'Hello, I have a question.'], $o);
    }

    private function enableTurnstile(): void
    {
        config(['services.turnstile.secret' => 'test-secret']);
    }

    // ---- phone ----

    public function test_valid_phone_is_stored(): void
    {
        $this->postJson(self::URL, $this->payload(['phone' => '+84 912-345.678']))->assertCreated();
        $this->assertSame('+84 912-345.678', ContactMessage::sole()->phone);
    }

    public function test_phone_is_trimmed_and_internal_whitespace_collapsed(): void
    {
        $this->postJson(self::URL, $this->payload(['phone' => "  (028)   3822\t 1234  "]))->assertCreated();
        $this->assertSame('(028) 3822 1234', ContactMessage::sole()->phone);
    }

    public function test_phone_is_optional(): void
    {
        $this->postJson(self::URL, $this->payload())->assertCreated();
        $this->postJson(self::URL, $this->payload(['email' => 'b@example.test', 'phone' => '   ']))->assertCreated();
        $this->postJson(self::URL, $this->payload(['email' => 'c@example.test', 'phone' => null]))->assertCreated();

        $this->assertSame(3, ContactMessage::whereNull('phone')->count());
    }

    public function test_invalid_phone_is_rejected(): void
    {
        foreach (['1234567', str_repeat('1', 21), '0912abc345', '+84<b>912345678</b>', ['0912345678'], '........', '--------', '+(12) 345-6', '(((( ))))'] as $i => $bad) {
            $this->postJson(self::URL, $this->payload(['email' => "p{$i}@example.test", 'phone' => $bad]))
                ->assertStatus(422)->assertJsonPath('code', 'validation_failed')->assertJsonValidationErrors('phone');
        }
        $this->assertSame(0, ContactMessage::count());
    }

    public function test_phone_with_at_least_eight_digits_and_separators_passes(): void
    {
        foreach (['0912345678', '12345678', '+1 (555) 123-4567', '028.3822.1234', '+84-912-345-678'] as $i => $ok) {
            $this->postJson(self::URL, $this->payload(['email' => "ok{$i}@example.test", 'phone' => $ok]))->assertCreated();
        }
        $this->assertSame(5, ContactMessage::count());
    }

    public function test_notification_mail_includes_phone_when_present(): void
    {
        config(['site.support_address' => 'support@example.test']);

        $this->postJson(self::URL, $this->payload(['phone' => '+84 912-345.678']))->assertCreated();
        $this->postJson(self::URL, $this->payload(['email' => 'b@example.test']))->assertCreated();

        [$withPhone, $withoutPhone] = ContactMessage::orderBy('id')->get()->all();
        Mail::assertQueued(ContactMessageReceived::class, 2);
        $this->assertStringContainsString('Phone: +84 912-345.678', (new ContactMessageReceived($withPhone))->render());
        $this->assertStringNotContainsString('Phone:', (new ContactMessageReceived($withoutPhone))->render());
    }

    public function test_notification_mail_escapes_phone(): void
    {
        $contact = ContactMessage::create([
            'name' => 'Ann Lee', 'email' => 'ann@example.test', 'phone' => '<script>x</script>', 'subject' => '', 'message' => 'Hello there, question.',
        ]);

        $html = (new ContactMessageReceived($contact))->render();
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringContainsString('Phone: &lt;script&gt;x&lt;/script&gt;', $html);
    }

    // ---- Turnstile ----

    public function test_token_not_required_and_no_call_when_no_secret(): void
    {
        Http::fake();
        $this->postJson(self::URL, $this->payload())->assertCreated();
        Http::assertNothingSent();
    }

    public function test_missing_token_rejected_when_secret_configured(): void
    {
        $this->enableTurnstile();
        Http::fake();

        $this->postJson(self::URL, $this->payload())
            ->assertStatus(422)
            ->assertJsonPath('code', 'validation_failed')
            ->assertJsonPath('errors.turnstile_token.0', 'Please complete the robot check.');
        Http::assertNothingSent();
        $this->assertSame(0, ContactMessage::count());
    }

    public function test_valid_token_passes_and_sends_secret_token_and_ip(): void
    {
        $this->enableTurnstile();
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response(['success' => true])]);

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok-ok']), ['REMOTE_ADDR' => '203.0.113.9'])
            ->assertCreated()->assertExactJson(['message' => 'Thank you. Your message has been received.']);

        $this->assertSame(1, ContactMessage::count());
        Http::assertSentCount(1);
        Http::assertSent(fn (Request $r) => $r->url() === TurnstileVerifier::ENDPOINT && $r->method() === 'POST'
            && $r['secret'] === 'test-secret' && $r['response'] === 'tok-ok' && $r['remoteip'] === '203.0.113.9');
    }

    public function test_failed_token_rejected(): void
    {
        $this->enableTurnstile();
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response(['success' => false, 'error-codes' => ['invalid-input-response']])]);

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok-bad']))
            ->assertStatus(422)
            ->assertJsonPath('code', 'validation_failed')
            ->assertJsonPath('errors.turnstile_token.0', 'The robot check failed. Please try again.');
        $this->assertSame(0, ContactMessage::count());
    }

    public function test_secret_error_codes_log_only_error_codes(): void
    {
        $this->enableTurnstile();
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response(['success' => false, 'error-codes' => ['invalid-input-secret']])]);
        Log::spy();

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'secret-tok-123', 'phone' => '0912345678']))
            ->assertStatus(422)->assertJsonValidationErrors('turnstile_token');

        Log::shouldHaveReceived('warning')->once()->withArgs(function (string $msg, array $ctx) {
            $flat = $msg.json_encode($ctx);

            return $ctx === ['error_codes' => ['invalid-input-secret']]
                && ! str_contains($flat, 'secret-tok-123') && ! str_contains($flat, 'ann@example.test')
                && ! str_contains($flat, 'test-secret') && ! str_contains($flat, '0912345678') && ! str_contains($flat, '127.0.0.1');
        });
    }

    public function test_missing_secret_error_code_is_logged(): void
    {
        $this->enableTurnstile();
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response(['success' => false, 'error-codes' => ['missing-input-secret']])]);
        Log::spy();

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok']))->assertStatus(422);

        Log::shouldHaveReceived('warning')->once()->with(\Mockery::any(), ['error_codes' => ['missing-input-secret']]);
    }

    public function test_visitor_token_errors_are_not_logged(): void
    {
        $this->enableTurnstile();
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response(['success' => false, 'error-codes' => ['invalid-input-response', 'timeout-or-duplicate']])]);
        Log::spy();

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok']))->assertStatus(422);

        Log::shouldNotHaveReceived('warning');
    }

    public function test_hostname_must_match_frontend_host_in_production(): void
    {
        $this->enableTurnstile();
        config(['site.frontend_url' => 'https://www.example.test']);
        $this->app['env'] = 'production';
        Http::fakeSequence(TurnstileVerifier::ENDPOINT)
            ->push(['success' => true, 'hostname' => 'evil.test'])
            ->push(['success' => true])
            ->push(['success' => true, 'hostname' => 'WWW.example.test']);

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok1']))
            ->assertStatus(422)->assertJsonPath('errors.turnstile_token.0', 'The robot check failed. Please try again.');
        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok2']))
            ->assertStatus(422)->assertJsonValidationErrors('turnstile_token');
        $this->assertSame(0, ContactMessage::count());

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok3']))->assertCreated();
        $this->assertSame(1, ContactMessage::count());
    }

    public function test_hostname_not_checked_outside_production(): void
    {
        $this->enableTurnstile();
        config(['site.frontend_url' => 'https://www.example.test']);
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response(['success' => true, 'hostname' => 'localhost'])]);

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok']))->assertCreated();
    }

    public function test_cloudflare_http_error_fails_closed(): void
    {
        $this->enableTurnstile();
        Http::fake([TurnstileVerifier::ENDPOINT => Http::response('oops', 500)]);

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'tok']))
            ->assertStatus(422)->assertJsonValidationErrors('turnstile_token');
        $this->assertSame(0, ContactMessage::count());
    }

    public function test_connection_error_fails_closed_and_logs_without_token_or_pii(): void
    {
        $this->enableTurnstile();
        Http::fake(fn () => throw new ConnectionException('timeout'));
        Log::spy();

        $this->postJson(self::URL, $this->payload(['turnstile_token' => 'secret-tok-123', 'phone' => '0912345678']))
            ->assertStatus(422)->assertJsonValidationErrors('turnstile_token');
        $this->assertSame(0, ContactMessage::count());

        Log::shouldHaveReceived('warning')->once()->withArgs(function (string $msg, array $ctx) {
            $flat = $msg.json_encode($ctx);

            return ! str_contains($flat, 'secret-tok-123') && ! str_contains($flat, 'ann@example.test')
                && ! str_contains($flat, 'test-secret') && ! str_contains($flat, '0912345678') && ! str_contains($flat, '127.0.0.1');
        });
    }

    public function test_no_cloudflare_call_when_other_fields_invalid(): void
    {
        $this->enableTurnstile();
        Http::fake();

        $this->postJson(self::URL, $this->payload(['message' => 'short', 'turnstile_token' => 'tok']))
            ->assertStatus(422)->assertJsonValidationErrors('message')->assertJsonMissingValidationErrors('turnstile_token');
        Http::assertNothingSent();
    }

    public function test_honeypot_short_circuits_before_turnstile(): void
    {
        $this->enableTurnstile();
        Http::fake();

        $this->postJson(self::URL, $this->payload(['website' => 'http://spam.test']))
            ->assertCreated()->assertExactJson(['message' => 'Thank you. Your message has been received.']);
        $this->postJson(self::URL, $this->payload(['email' => 'x@example.test', 'website' => 'http://spam.test', 'turnstile_token' => 'tok']))
            ->assertCreated();

        Http::assertNothingSent();
        $this->assertSame(0, ContactMessage::count());
        Mail::assertNothingQueued();
    }
}
