<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\UserLearningSetting;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;

class DecksAndSettingsTest extends VocabularyTestCase
{
    private const URL = '/api/v1/vocabulary/decks';

    public function test_guest_is_401(): void
    {
        $this->getJson(self::URL)->assertStatus(401);
        $this->getJson('/api/v1/vocabulary/settings')->assertStatus(401);
        $this->putJson('/api/v1/vocabulary/settings', [])->assertStatus(401);
    }

    public function test_lists_published_system_decks_and_own_decks_only(): void
    {
        $sys = VocabDeck::factory()->create(['title' => 'Sys', 'status' => 'PUBLISHED']);
        VocabDeck::factory()->create(['title' => 'SysDraft', 'status' => 'DRAFT']);
        VocabDeck::factory()->create(['title' => 'SysArchived', 'status' => 'ARCHIVED']);
        VocabDeck::factory()->ownedBy($this->learner)->create(['title' => 'Mine']);
        VocabDeck::factory()->ownedBy(User::factory()->create())->create(['title' => 'Theirs']);
        $w = $this->word('curriculum');
        VocabDeckWord::create(['deck_id' => $sys->id, 'word_id' => $w->id, 'position' => 1]);
        VocabDeckWord::create(['deck_id' => $sys->id, 'word_id' => $this->word('hidden', 'DRAFT')->id, 'position' => 2]);

        $res = $this->actingAs($this->learner)->getJson(self::URL)->assertOk();
        $this->assertSame(['Sys', 'Mine'], array_column($res->json('data'), 'title'));
        $res->assertJsonPath('data.0.kind', 'SYSTEM')->assertJsonPath('data.0.word_count', 1)->assertJsonPath('data.1.kind', 'PERSONAL');
    }

    public function test_newest_sort_orders_decks_by_creation_date_without_changing_the_default_order(): void
    {
        VocabDeck::factory()->create([
            'title' => 'Older system deck',
            'status' => 'PUBLISHED',
            'position' => 1,
            'created_at' => now()->subDays(3),
        ]);
        VocabDeck::factory()->create([
            'title' => 'Newer system deck',
            'status' => 'PUBLISHED',
            'position' => 2,
            'created_at' => now()->subDay(),
        ]);
        VocabDeck::factory()->ownedBy($this->learner)->create([
            'title' => 'Personal deck',
            'created_at' => now(),
        ]);

        $this->actingAs($this->learner);
        $default = $this->getJson(self::URL)->assertOk();
        $this->assertSame(
            ['Older system deck', 'Newer system deck', 'Personal deck'],
            array_column($default->json('data'), 'title'),
        );

        $newest = $this->getJson(self::URL.'?sort=newest')->assertOk();
        $this->assertSame(
            ['Newer system deck', 'Older system deck', 'Personal deck'],
            array_column($newest->json('data'), 'title'),
        );

        $this->getJson(self::URL.'?sort=oldest')->assertUnprocessable()->assertJsonValidationErrors('sort');
    }

    public function test_deck_detail_visibility_and_words(): void
    {
        $sys = VocabDeck::factory()->create(['status' => 'PUBLISHED']);
        $draft = VocabDeck::factory()->create(['status' => 'DRAFT']);
        $theirs = VocabDeck::factory()->ownedBy(User::factory()->create())->create();
        $w = $this->word('curriculum');
        $hidden = $this->word('hidden', 'DRAFT');
        VocabDeckWord::create(['deck_id' => $sys->id, 'word_id' => $w->id, 'position' => 1]);
        VocabDeckWord::create(['deck_id' => $sys->id, 'word_id' => $hidden->id, 'position' => 2]);
        $this->actingAs($this->learner);

        $this->getJson(self::URL.'/'.$sys->public_id)->assertOk()->assertJsonCount(1, 'data.words')
            ->assertJsonPath('data.words.0.word.headword', 'curriculum')->assertJsonPath('data.words.0.word.saved', false);
        $this->getJson(self::URL.'/'.$draft->public_id)->assertStatus(404);
        $this->getJson(self::URL.'/'.$theirs->public_id)->assertStatus(404);
    }

    public function test_personal_deck_crud_and_membership(): void
    {
        $bank = $this->word('curriculum');
        $draft = $this->word('secret', 'DRAFT');
        $mine = UserWord::factory()->create(['user_id' => $this->learner->id, 'term' => 'foo', 'term_key' => 'foo']);
        $foreign = UserWord::factory()->create(['user_id' => $this->admin->id]);
        $this->actingAs($this->learner);

        $this->postJson(self::URL, [])->assertStatus(422)->assertJsonValidationErrors('title');
        $id = $this->postJson(self::URL, ['title' => '  <i>My</i> deck ', 'description' => 'd'])->assertStatus(201)
            ->assertJsonPath('data.title', 'My deck')->assertJsonPath('data.kind', 'PERSONAL')->json('data.id');

        $this->putJson(self::URL."/$id/words/{$bank->public_id}")->assertStatus(204);
        $this->putJson(self::URL."/$id/words/{$bank->public_id}")->assertStatus(204); // idempotent
        $this->putJson(self::URL."/$id/words/{$mine->public_id}")->assertStatus(204);
        $this->putJson(self::URL."/$id/words/{$draft->public_id}")->assertStatus(404);
        $this->putJson(self::URL."/$id/words/{$foreign->public_id}")->assertStatus(404);
        $this->assertSame(2, VocabDeckWord::query()->count());
        $this->assertSame(1, VocabDeckWord::query()->whereNull('user_word_id')->count());
        $this->assertSame(1, VocabDeckWord::query()->whereNull('word_id')->count());

        $this->getJson(self::URL."/$id")->assertJsonCount(2, 'data.words')->assertJsonPath('data.word_count', 2)
            ->assertJsonPath('data.words.1.user_word.term', 'foo');
        $this->getJson('/api/v1/vocabulary/my-words?deck='.$id)->assertJsonCount(1, 'data'); // the custom word; the bank word is not saved

        $this->patchJson(self::URL."/$id", ['title' => 'Renamed'])->assertOk()->assertJsonPath('data.title', 'Renamed');
        $this->deleteJson(self::URL."/$id/words/{$bank->public_id}")->assertStatus(204);
        $this->assertSame(1, VocabDeckWord::query()->count());
        $this->deleteJson(self::URL."/$id")->assertStatus(204);
        $this->getJson(self::URL."/$id")->assertStatus(404);
    }

    public function test_system_and_foreign_decks_cannot_be_modified(): void
    {
        $sys = VocabDeck::factory()->create(['status' => 'PUBLISHED']);
        $theirs = VocabDeck::factory()->ownedBy($this->admin)->create();
        $w = $this->word('curriculum');
        $this->actingAs($this->learner);
        foreach ([$sys, $theirs] as $deck) {
            $this->patchJson(self::URL.'/'.$deck->public_id, ['title' => 'x'])->assertStatus(404);
            $this->deleteJson(self::URL.'/'.$deck->public_id)->assertStatus(404);
            $this->putJson(self::URL.'/'.$deck->public_id.'/words/'.$w->public_id)->assertStatus(404);
            $this->deleteJson(self::URL.'/'.$deck->public_id.'/words/'.$w->public_id)->assertStatus(404);
        }
        $this->assertSame(0, VocabDeckWord::query()->count());
        $this->assertNull($theirs->fresh()->deleted_at);
    }

    public function test_settings_defaults_lazy_create_and_validation(): void
    {
        $this->actingAs($this->learner);
        $this->getJson('/api/v1/vocabulary/settings')->assertOk()->assertExactJson(['data' => [
            'daily_new_cards' => 10, 'accent' => 'en-GB', 'show_vi' => true, 'sound' => true, 'speech_rate' => 1.0]]);
        $this->assertSame(0, UserLearningSetting::query()->count());

        $this->putJson('/api/v1/vocabulary/settings', ['daily_new_cards' => 15, 'accent' => 'en-AU', 'show_vi' => false, 'speech_rate' => 0.5])->assertOk()
            ->assertJsonPath('data.daily_new_cards', 15)->assertJsonPath('data.accent', 'en-AU')->assertJsonPath('data.show_vi', false)
            ->assertJsonPath('data.speech_rate', 0.5)->assertJsonPath('data.sound', true);
        $this->putJson('/api/v1/vocabulary/settings', ['sound' => false])->assertOk()->assertJsonPath('data.daily_new_cards', 15)->assertJsonPath('data.sound', false);
        $this->assertSame(1, UserLearningSetting::query()->count());
        $this->assertSame(0, UserLearningSetting::query()->where('user_id', $this->admin->id)->count());

        foreach ([['daily_new_cards' => 7], ['accent' => 'fr-FR'], ['speech_rate' => 2], ['speech_rate' => 0.4], ['speech_rate' => 1.25], ['show_vi' => 'maybe']] as $bad) {
            $this->putJson('/api/v1/vocabulary/settings', $bad)->assertStatus(422);
        }
        $this->actingAs($this->admin)->getJson('/api/v1/vocabulary/settings')->assertJsonPath('data.daily_new_cards', 10);
    }

    public function test_deck_and_deck_word_caps_are_enforced_with_limit_reached(): void
    {
        config(['vocabulary.limits.decks' => 2, 'vocabulary.limits.deck_words' => 2]);
        $this->actingAs($this->learner);
        $first = $this->postJson(self::URL, ['title' => 'A'])->assertStatus(201)->json('data.id');
        $this->postJson(self::URL, ['title' => 'B'])->assertStatus(201);
        $this->postJson(self::URL, ['title' => 'C'])->assertStatus(422)->assertJson(['reason' => 'limit_reached'])->assertJsonValidationErrors('title');
        $this->assertSame(2, VocabDeck::query()->where('owner_user_id', $this->learner->id)->count());

        $w1 = $this->word('one');
        $w2 = $this->word('two');
        $w3 = $this->word('three');
        $this->putJson(self::URL."/$first/words/{$w1->public_id}")->assertStatus(204);
        $this->putJson(self::URL."/$first/words/{$w2->public_id}")->assertStatus(204);
        $this->putJson(self::URL."/$first/words/{$w1->public_id}")->assertStatus(204); // idempotent even when full
        $this->putJson(self::URL."/$first/words/{$w3->public_id}")->assertStatus(422)->assertJson(['reason' => 'limit_reached'])->assertJsonValidationErrors('word');
        $this->assertSame(2, VocabDeckWord::query()->where('deck_id', VocabDeck::query()->where('public_id', $first)->value('id'))->count());
    }
}
