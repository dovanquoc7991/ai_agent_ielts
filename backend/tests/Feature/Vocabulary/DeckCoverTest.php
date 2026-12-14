<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class DeckCoverTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/decks';

    private const ADMIN = '/api/v1/admin/vocabulary/decks';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    private function png(int $size = 200): UploadedFile
    {
        return UploadedFile::fake()->image('c.png', $size, $size);
    }

    private function files(): array
    {
        return Storage::disk('local')->allFiles('deck-covers');
    }

    public function test_create_with_png_and_jpeg_cover_stores_a_private_file_and_returns_cover_url(): void
    {
        $res = $this->actingAs($this->learner)->post(self::URL, ['title' => 'Pic', 'cover' => $this->png()], ['Accept' => 'application/json'])->assertCreated();
        $id = $res->json('data.id');
        $this->assertStringContainsString("/api/v1/vocabulary/decks/{$id}/cover", $res->json('data.cover_url'));
        $this->assertMatchesRegularExpression("#^deck-covers/{$id}/cover-[a-f0-9]{32}\\.png$#", $this->files()[0]);

        $jpg = $this->post(self::URL, ['title' => 'Pic2', 'cover' => UploadedFile::fake()->image('c.jpg', 100, 100)], ['Accept' => 'application/json'])->assertCreated();
        $this->assertStringEndsWith('.jpg', VocabDeck::query()->where('public_id', $jpg->json('data.id'))->value('cover_path'));
    }

    public function test_json_only_requests_still_work_and_have_null_cover(): void
    {
        $this->actingAs($this->learner)->postJson(self::URL, ['title' => 'Plain'])->assertCreated()->assertJsonPath('data.cover_url', null);
    }

    public function test_update_via_method_spoofed_post_replaces_and_removes_the_cover(): void
    {
        $this->actingAs($this->learner);
        $id = $this->post(self::URL, ['title' => 'Pic', 'cover' => $this->png()], ['Accept' => 'application/json'])->json('data.id');
        $first = $this->files()[0];

        $this->post(self::URL."/{$id}", ['_method' => 'PATCH', 'cover' => $this->png(300)], ['Accept' => 'application/json'])->assertOk();
        $files = $this->files();
        $this->assertCount(1, $files);
        $this->assertNotSame($first, $files[0]);

        $this->post(self::URL."/{$id}", ['_method' => 'PATCH', 'remove_cover' => 'true'], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.cover_url', null);
        $this->assertSame([], $this->files());

        $this->patchJson(self::URL."/{$id}", ['title' => 'Renamed'])->assertOk()->assertJsonPath('data.title', 'Renamed');
    }

    public function test_invalid_covers_are_422_and_nothing_is_stored(): void
    {
        $this->actingAs($this->learner);
        $accept = ['Accept' => 'application/json'];
        $this->post(self::URL, ['title' => 'A', 'cover' => UploadedFile::fake()->image('c.gif', 100, 100)], $accept)->assertStatus(422)->assertJsonValidationErrors('cover');
        $this->post(self::URL, ['title' => 'A', 'cover' => UploadedFile::fake()->create('c.png', 10, 'text/plain')], $accept)->assertStatus(422)->assertJsonValidationErrors('cover');
        $this->post(self::URL, ['title' => 'A', 'cover' => UploadedFile::fake()->image('c.png', 100, 100)->size(3000)], $accept)->assertStatus(422)->assertJsonValidationErrors('cover');
        $this->post(self::URL, ['title' => 'A', 'cover' => $this->png(32)], $accept)->assertStatus(422)->assertJsonValidationErrors('cover');
        $this->post(self::URL, ['title' => 'A', 'cover' => $this->png(2100)], $accept)->assertStatus(422)->assertJsonValidationErrors('cover');
        $this->assertSame([], $this->files());
        $this->assertSame(0, VocabDeck::query()->where('owner_user_id', $this->learner->id)->count());
    }

    public function test_cover_is_served_to_owner_and_to_others_only_for_system_decks(): void
    {
        $this->actingAs($this->learner);
        $mine = $this->post(self::URL, ['title' => 'Mine', 'cover' => $this->png()], ['Accept' => 'application/json'])->json('data.id');
        $res = $this->get(self::URL."/{$mine}/cover")->assertOk();
        $this->assertSame('image/png', $res->headers->get('Content-Type'));
        $this->assertSame('nosniff', $res->headers->get('X-Content-Type-Options'));
        $this->assertStringContainsString('private', $res->headers->get('Cache-Control'));
        $this->assertStringContainsString('no-cache', $res->headers->get('Cache-Control'));

        $other = User::factory()->create(['password' => self::PASSWORD]);
        $this->actingAs($other)->getJson(self::URL."/{$mine}/cover")->assertNotFound();

        $this->actingAs($this->admin)->post(self::ADMIN, ['title' => 'Sys', 'cover' => $this->png()], ['Accept' => 'application/json'])->assertCreated();
        $sys = VocabDeck::query()->whereNull('owner_user_id')->firstOrFail();
        $this->actingAs($other)->getJson(self::URL."/{$sys->public_id}/cover")->assertNotFound(); // DRAFT
        $sys->update(['status' => 'PUBLISHED']);
        $this->actingAs($other)->get(self::URL."/{$sys->public_id}/cover")->assertOk();
        $this->actingAs($other)->getJson(self::URL."/{$sys->public_id}")->assertJsonPath('data.cover_url', fn ($u) => str_contains($u, '/cover'));
    }

    public function test_cover_is_404_without_one_and_system_decks_are_not_editable_by_learners(): void
    {
        $plain = VocabDeck::factory()->ownedBy($this->learner)->create();
        $sys = VocabDeck::factory()->create(['status' => 'PUBLISHED']);
        $this->actingAs($this->learner)->getJson(self::URL."/{$plain->public_id}/cover")->assertNotFound();
        $this->post(self::URL."/{$sys->public_id}", ['_method' => 'PATCH', 'cover' => $this->png()], ['Accept' => 'application/json'])->assertNotFound();
        $this->assertNull($sys->fresh()->cover_path);
        $this->assertSame([], $this->files());
    }

    public function test_another_users_deck_cannot_be_given_a_cover(): void
    {
        $theirs = VocabDeck::factory()->ownedBy(User::factory()->create())->create();
        $this->actingAs($this->learner)->post(self::URL."/{$theirs->public_id}", ['_method' => 'PATCH', 'cover' => $this->png()], ['Accept' => 'application/json'])->assertNotFound();
    }

    public function test_soft_delete_keeps_the_file_and_hard_delete_removes_it(): void
    {
        $this->actingAs($this->learner);
        $id = $this->post(self::URL, ['title' => 'Pic', 'cover' => $this->png()], ['Accept' => 'application/json'])->json('data.id');
        $this->deleteJson(self::URL."/{$id}")->assertNoContent();
        $this->assertSame([], $this->files());
        $this->assertNull(VocabDeck::withTrashed()->where('public_id', $id)->value('cover_path'));
    }

    public function test_soft_deleting_a_system_deck_keeps_its_cover_and_hard_delete_removes_it(): void
    {
        $this->actingAs($this->admin)->post(self::ADMIN, ['title' => 'Sys', 'cover' => $this->png()], ['Accept' => 'application/json'])->assertCreated();
        $deck = VocabDeck::query()->whereNull('owner_user_id')->firstOrFail();
        $this->deleteJson(self::ADMIN."/{$deck->public_id}")->assertNoContent();
        $this->assertCount(1, $this->files());
        VocabDeck::withTrashed()->whereKey($deck->id)->firstOrFail()->forceDelete();
        $this->assertSame([], $this->files());
    }

    public function test_cover_writes_are_throttled_at_ten_per_minute(): void
    {
        $this->actingAs($this->learner);
        for ($i = 0; $i < 10; $i++) {
            $this->postJson(self::URL, ['title' => "D{$i}"])->assertCreated();
        }
        $this->postJson(self::URL, ['title' => 'Over'])->assertStatus(429);
    }

    public function test_bank_word_flag_ignores_unpublished_words(): void
    {
        $deck = VocabDeck::factory()->ownedBy($this->learner)->create();
        $draft = $this->word('draftword', 'DRAFT');
        VocabDeckWord::create(['deck_id' => $deck->id, 'word_id' => $draft->id, 'position' => 1]);
        $res = $this->actingAs($this->learner)->getJson(self::URL.'?word='.$draft->public_id)->assertOk();
        $this->assertFalse($res->json('data.0.has_word'));
    }

    public function test_admin_uploads_replaces_serves_and_removes_a_system_cover(): void
    {
        $this->actingAs($this->admin);
        $accept = ['Accept' => 'application/json'];
        $res = $this->post(self::ADMIN, ['title' => 'Sys', 'cover' => $this->png()], $accept)->assertCreated();
        $id = $res->json('data.id');
        $this->assertStringContainsString("/api/v1/admin/vocabulary/decks/{$id}/cover", $res->json('data.cover_url'));
        $this->assertStringContainsString('no-store', $this->get(self::ADMIN."/{$id}/cover")->assertOk()->headers->get('Cache-Control'));
        $old = $this->files()[0];

        $this->post(self::ADMIN."/{$id}", ['_method' => 'PATCH', 'cover' => $this->png(150)], $accept)->assertOk();
        $this->assertCount(1, $this->files());
        $this->assertNotSame($old, $this->files()[0]);
        $this->audit('vocab_deck.updated');

        $this->post(self::ADMIN."/{$id}", ['_method' => 'PATCH', 'remove_cover' => '1'], $accept)->assertOk()->assertJsonPath('data.cover_url', null);
        $this->get(self::ADMIN."/{$id}/cover", $accept)->assertNotFound();
        $this->assertSame([], $this->files());

        $this->post(self::ADMIN."/{$id}", ['_method' => 'PATCH', 'cover' => $this->png(10)], $accept)->assertStatus(422)->assertJsonValidationErrors('cover');
    }

    public function test_learner_cannot_use_the_admin_cover_route(): void
    {
        $sys = VocabDeck::factory()->create(['status' => 'PUBLISHED']);
        $this->actingAs($this->learner)->getJson(self::ADMIN."/{$sys->public_id}/cover")->assertForbidden();
    }

    public function test_scope_and_sort_filters(): void
    {
        VocabDeck::factory()->create(['title' => 'beta sys', 'status' => 'PUBLISHED', 'created_at' => now()->subDays(2)]);
        $mineA = VocabDeck::factory()->ownedBy($this->learner)->create(['title' => 'Zeta', 'created_at' => now()->subDay()]);
        $mineB = VocabDeck::factory()->ownedBy($this->learner)->create(['title' => 'alpha', 'created_at' => now()]);
        VocabDeck::factory()->ownedBy(User::factory()->create())->create(['title' => 'Theirs']);
        foreach (['w1', 'w2'] as $i => $h) {
            VocabDeckWord::create(['deck_id' => $mineA->id, 'word_id' => $this->word($h)->id, 'position' => $i + 1]);
        }
        VocabDeckWord::create(['deck_id' => $mineB->id, 'word_id' => $this->word('w3')->id, 'position' => 1]);
        $titles = fn (string $q) => array_column($this->actingAs($this->learner)->getJson(self::URL.$q)->assertOk()->json('data'), 'title');

        $this->assertSame(['alpha', 'Zeta'], $titles('?scope=mine&sort=newest'));
        $this->assertSame(['alpha', 'beta sys', 'Zeta'], $titles('?sort=alpha'));
        $this->assertSame(['Zeta', 'alpha', 'beta sys'], $titles('?sort=words'));
        $this->assertSame(['beta sys', 'alpha', 'Zeta'], $titles('?scope=all&sort=newest'));
        $this->getJson(self::URL.'?scope=other')->assertUnprocessable()->assertJsonValidationErrors('scope');
        $this->getJson(self::URL.'?sort=bogus')->assertUnprocessable()->assertJsonValidationErrors('sort');
        $this->getJson(self::URL.'?per_page=51')->assertUnprocessable();
    }

    public function test_has_word_flag_for_bank_and_own_words(): void
    {
        $in = VocabDeck::factory()->ownedBy($this->learner)->create(['title' => 'In']);
        $out = VocabDeck::factory()->ownedBy($this->learner)->create(['title' => 'Out']);
        $bank = $this->word('alpha');
        VocabDeckWord::create(['deck_id' => $in->id, 'word_id' => $bank->id, 'position' => 1]);
        $own = UserWord::factory()->create(['user_id' => $this->learner->id]);
        VocabDeckWord::create(['deck_id' => $out->id, 'user_word_id' => $own->id, 'position' => 1]);

        $flags = fn (string $ref) => collect($this->actingAs($this->learner)->getJson(self::URL.'?word='.$ref)->assertOk()->json('data'))->pluck('has_word', 'title')->all();
        $this->assertSame(['In' => true, 'Out' => false], $flags($bank->public_id));
        $this->assertSame(['In' => false, 'Out' => true], $flags($own->public_id));
        $this->assertArrayNotHasKey('has_word', $this->getJson(self::URL)->json('data.0'));
    }
}
