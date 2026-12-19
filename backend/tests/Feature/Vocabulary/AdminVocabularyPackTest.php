<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\PackStatus;
use App\Enums\VocabDeckStatus;
use App\Models\AuditLog;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Admin: vocabulary types, packs, stations (topics of a pack), station words, the even-distribution helper and AI drafts by station. */
class AdminVocabularyPackTest extends VocabularyTestCase
{
    private const URL = '/api/v1/admin/vocabulary';

    private VocabGroup $toeic;

    protected function setUp(): void
    {
        parent::setUp();
        $this->toeic = VocabGroup::query()->firstOrCreate(['slug' => 'toeic'], ['name_en' => 'TOEIC', 'name_vi' => 'TOEIC', 'art' => 'toeic', 'position' => 2]);
        $this->actingAs($this->admin);
    }

    private function pack(array $over = []): VocabPack
    {
        return VocabPack::factory()->create($over + ['group_id' => $this->toeic->id]);
    }

    /** The public id of a new station of the topic (the topic is made when missing). */
    private function station(VocabPack $pack, string $topic): string
    {
        $this->topic($topic);

        return $this->postJson(self::URL."/packs/{$pack->public_id}/stations", ['topic' => $topic])->assertCreated()->json('data.id');
    }

    /** @return list<string> public ids of $n new published bank words */
    private function bankWords(int $n, string $prefix = 'w'): array
    {
        return array_map(fn ($i) => $this->word(sprintf('%s%02d', $prefix, $i))->public_id, range(1, $n));
    }

    private function attach(string $station, array $ids)
    {
        return $this->postJson(self::URL."/stations/$station/words/bulk", ['word_ids' => $ids]);
    }

    /** @return list<string> */
    private function stationWords(VocabPack $pack, string $station): array
    {
        $s = collect($this->getJson(self::URL."/packs/{$pack->public_id}")->assertOk()->json('data.stations'))->firstWhere('id', $station);

        return array_column($s['words'], 'word');
    }

    private function started(string $station, int $users = 1): void
    {
        $deck = VocabDeck::query()->where('public_id', $station)->firstOrFail();
        for ($i = 0; $i < $users; $i++) {
            DB::table('vocab_deck_steps')->insert(['user_id' => User::factory()->create()->id, 'deck_id' => $deck->id, 'kind' => 'SESSION', 'number' => 1,
                'best_correct' => 5, 'total' => 5, 'completed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    private function newWord(string $word, array $over = []): array
    {
        return $over + ['word' => $word, 'part_of_speech' => 'noun', 'ipa_uk' => '/x/', 'vietnamese_meaning' => 'nghia '.$word, 'english_definition' => 'def '.$word, 'examples' => ["The {$word} is here."]];
    }

    // --- authorization ---

    public function test_guest_and_learner_are_refused_on_every_new_route(): void
    {
        $id = str_repeat('A', 26);
        $calls = [['get', '/groups'], ['post', '/groups'], ['patch', '/groups/toeic'], ['get', '/groups/toeic/packs'], ['post', '/groups/toeic/packs'], ['put', '/groups/toeic/packs/order'],
            ['get', "/packs/$id"], ['patch', "/packs/$id"], ['delete', "/packs/$id"], ['post', "/packs/$id/distribute"], ['post', "/packs/$id/words/bulk"],
            ['post', "/packs/$id/stations"], ['put', "/packs/$id/stations/order"], ['patch', "/stations/$id"], ['delete', "/stations/$id"],
            ['post', "/stations/$id/words"], ['post', "/stations/$id/words/bulk"], ['put', "/stations/$id/words/order"], ['delete', "/stations/$id/words/$id"],
            ['post', "/stations/$id/words/$id/move"], ['get', '/words'], ['patch', '/topics/education'], ['delete', '/topics/education']];
        $this->app['auth']->forgetGuards();
        foreach ($calls as [$m, $p]) {
            $this->{$m.'Json'}(self::URL.$p)->assertStatus(401);
        }
        $this->actingAs($this->learner);
        foreach ($calls as [$m, $p]) {
            $this->{$m.'Json'}(self::URL.$p)->assertStatus(403);
        }
        $this->assertSame(0, VocabPack::query()->where('group_id', $this->toeic->id)->count());
    }

    // --- types and packs ---

    public function test_types_are_created_changed_and_never_deleted(): void
    {
        $body = ['slug' => 'business', 'name_en' => 'Business', 'name_vi' => 'Kinh doanh', 'art' => 'generic'];
        $this->postJson(self::URL.'/groups', $body)->assertCreated()->assertJsonPath('data.id', 'business')->assertJsonPath('data.packs_count', 0);
        $this->audit('vocab_group.created');
        $this->postJson(self::URL.'/groups', $body)->assertStatus(422)->assertJsonPath('reason', 'duplicate_group');
        $this->postJson(self::URL.'/groups', ['slug' => 'Bad Slug', 'name_en' => 'x'])->assertStatus(422)->assertJsonValidationErrors(['slug', 'name_vi']);
        $this->patchJson(self::URL.'/groups/business', ['name_en' => 'Biz', 'visible' => false, 'art' => 'toeic'])->assertOk()->assertJsonPath('data.name_en', 'Biz')->assertJsonPath('data.visible', false);
        $this->audit('vocab_group.updated');
        $this->patchJson(self::URL.'/groups/business', ['slug' => 'other'])->assertStatus(422)->assertJsonValidationErrors('slug');
        $this->patchJson(self::URL.'/groups/business', ['art' => 'nope'])->assertStatus(422);
        $this->patchJson(self::URL.'/groups/missing', ['name_en' => 'x'])->assertNotFound();
        $this->deleteJson(self::URL.'/groups/business')->assertStatus(405);
        $this->getJson(self::URL.'/groups')->assertOk()->assertJsonFragment(['id' => 'ielts']);
    }

    public function test_pack_lifecycle_create_update_publish_archive_restore(): void
    {
        $body = ['slug' => 'core-50', 'name_en' => 'Core 50', 'name_vi' => 'Co ban 50', 'difficulty' => 1, 'range_label' => '300-450', 'target_words' => 50];
        $res = $this->postJson(self::URL.'/groups/toeic/packs', $body)->assertCreated()->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.learners_started', 0);
        $id = $res->json('data.id');
        $this->audit('vocab_pack.created');
        $this->postJson(self::URL.'/groups/toeic/packs', $body)->assertStatus(422)->assertJsonPath('reason', 'duplicate_pack');
        $this->postJson(self::URL.'/groups/toeic/packs', ['slug' => 'x', 'name_en' => 'X', 'name_vi' => 'X', 'difficulty' => 9])->assertStatus(422)->assertJsonValidationErrors('difficulty');
        $this->postJson(self::URL.'/groups/toeic/packs', ['status' => 'PUBLISHED'] + $body)->assertStatus(422);

        $this->patchJson(self::URL."/packs/$id", ['name_en' => 'Core fifty', 'difficulty' => 2])->assertOk()->assertJsonPath('data.name_en', 'Core fifty')->assertJsonPath('data.difficulty', 2);
        $this->audit('vocab_pack.updated');

        // Publishing needs a station with a full session (10 words).
        $this->patchJson(self::URL."/packs/$id", ['status' => 'PUBLISHED'])->assertStatus(422)->assertJsonPath('reason', 'pack_too_small');
        $pack = VocabPack::query()->where('public_id', $id)->firstOrFail();
        $station = $this->station($pack, 'office');
        $this->attach($station, $this->bankWords(9))->assertCreated();
        $this->patchJson(self::URL."/packs/$id", ['status' => 'PUBLISHED'])->assertStatus(422)->assertJsonPath('reason', 'pack_too_small');
        $this->attach($station, $this->bankWords(1, 'extra'))->assertCreated();
        $this->patchJson(self::URL."/packs/$id", ['status' => 'PUBLISHED'])->assertOk()->assertJsonPath('data.status', 'PUBLISHED')->assertJsonPath('data.checks.can_publish', true);
        $this->assertSame(VocabDeckStatus::PUBLISHED, VocabDeck::query()->where('public_id', $station)->firstOrFail()->status);

        // Archive is never a hard delete; the station, words and learners' steps stay and restoring returns them.
        $this->started($station, 2);
        $this->deleteJson(self::URL."/packs/$id")->assertNoContent();
        $this->audit('vocab_pack.archived');
        $this->assertSame(PackStatus::ARCHIVED, $pack->refresh()->status);
        $this->assertSame(2, DB::table('vocab_deck_steps')->count());
        $this->getJson(self::URL.'/groups/toeic/packs')->assertOk()->assertJsonPath('data.0.status', 'ARCHIVED');
        $this->getJson(self::URL.'/groups/toeic/packs?status=PUBLISHED')->assertOk()->assertJsonCount(0, 'data');
        $this->patchJson(self::URL."/packs/$id", ['status' => 'PUBLISHED'])->assertOk()->assertJsonPath('data.learners_started', 2)->assertJsonPath('data.words_count', 10);
    }

    public function test_packs_are_reordered_and_foreign_ids_are_refused(): void
    {
        [$a, $b, $c] = [$this->pack(['position' => 1]), $this->pack(['position' => 2]), $this->pack(['position' => 3])];
        $this->putJson(self::URL.'/groups/toeic/packs/order', ['ids' => [$c->public_id, $a->public_id]])->assertOk();
        $this->assertSame([$c->id, $a->id, $b->id], VocabPack::query()->where('group_id', $this->toeic->id)->orderBy('position')->pluck('id')->all());
        $this->audit('vocab_pack.reordered');
        $this->putJson(self::URL.'/groups/toeic/packs/order', ['ids' => [$a->public_id, 'X'.substr($b->public_id, 1)]])->assertStatus(422)->assertJsonPath('reason', 'invalid_order');
    }

    // --- topics ---

    public function test_topic_rename_follows_stations_and_delete_is_blocked_while_used(): void
    {
        $pack = $this->pack();
        $station = $this->station($pack, 'office');
        $this->patchJson(self::URL.'/topics/office', ['name' => 'Office life', 'name_vi' => 'Van phong'])->assertOk()->assertJsonPath('data.name', 'Office life');
        $this->audit('vocab_topic.updated');
        $this->assertSame('Office life', VocabDeck::query()->where('public_id', $station)->firstOrFail()->title);
        $this->patchJson(self::URL.'/topics/office', [])->assertStatus(422);
        $this->topic('other')->update(['name_en' => 'Taken']);
        $this->patchJson(self::URL.'/topics/office', ['name' => 'Taken'])->assertStatus(422)->assertJsonValidationErrors('name');

        $this->deleteJson(self::URL.'/topics/office')->assertStatus(409)->assertJsonPath('reason', 'topic_in_use');
        // Even a removed (archived) station keeps the topic in use: it can be restored.
        $this->deleteJson(self::URL."/stations/$station")->assertNoContent();
        $this->deleteJson(self::URL.'/topics/office')->assertStatus(409)->assertJsonPath('reason', 'topic_in_use');
        $this->deleteJson(self::URL.'/topics/other')->assertNoContent();
        $this->audit('vocab_topic.deleted');
        $this->assertNull(VocabTopic::query()->where('slug', 'other')->first());
    }

    public function test_the_ielts_topic_list_leaves_out_topics_of_other_types(): void
    {
        $this->topic('education');
        $this->postJson(self::URL.'/topics/education/words', ['level' => 'Basic'] + $this->newWord('school'))->assertCreated();
        $this->station($this->pack(), 'biz-office');
        $slugs = collect($this->getJson(self::URL.'/topics')->assertOk()->json('data'))->pluck('id')->all();
        $this->assertContains('education', $slugs);
        $this->assertNotContains('biz-office', $slugs);
        $all = collect($this->getJson(self::URL.'/topics?scope=all')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame(1, $all['biz-office']['packs_count']);
    }

    // --- stations ---

    public function test_a_station_is_added_renamed_reordered_and_removed_with_its_words_kept(): void
    {
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        $this->audit('vocab_station.added');
        $b = $this->postJson(self::URL."/packs/{$pack->public_id}/stations", ['topic' => ['slug' => 'meetings', 'name' => 'Meetings', 'name_vi' => 'Cuoc hop']])
            ->assertCreated()->assertJsonPath('data.topic.id', 'meetings')->assertJsonPath('data.title', 'Meetings')->json('data.id');
        $this->assertNotNull(VocabTopic::query()->where('slug', 'meetings')->first());
        $this->postJson(self::URL."/packs/{$pack->public_id}/stations", ['topic' => 'office'])->assertStatus(422)->assertJsonPath('reason', 'duplicate_station');
        $this->postJson(self::URL."/packs/{$pack->public_id}/stations", ['topic' => 'nope'])->assertStatus(422);
        $this->postJson(self::URL."/packs/{$pack->public_id}/stations", ['topic' => ['slug' => 'office', 'name' => 'Office 2', 'name_vi' => 'x']])->assertStatus(422)->assertJsonValidationErrors('topic.slug');

        $this->patchJson(self::URL."/stations/$a", ['title' => 'My office', 'title_vi' => 'Van phong cua toi'])->assertOk()->assertJsonPath('data.title', 'My office')->assertJsonPath('data.renamed', true);
        $this->audit('vocab_station.renamed');
        $this->patchJson(self::URL."/stations/$a", ['title' => null, 'title_vi' => null])->assertOk()->assertJsonPath('data.title', 'Office')->assertJsonPath('data.renamed', false);
        $this->patchJson(self::URL."/stations/$b", ['position' => 1])->assertOk();
        $this->assertSame([$b, $a], array_column($this->getJson(self::URL."/packs/{$pack->public_id}")->json('data.stations'), 'id'));
        $this->putJson(self::URL."/packs/{$pack->public_id}/stations/order", ['ids' => [$a, $b]])->assertOk()->assertJsonPath('data.stations.0.id', $a);
        $this->putJson(self::URL."/packs/{$pack->public_id}/stations/order", ['ids' => [$a, $a]])->assertStatus(422)->assertJsonPath('reason', 'invalid_order');

        $ids = $this->bankWords(3);
        $this->attach($a, $ids)->assertCreated();
        $this->deleteJson(self::URL."/stations/$a")->assertNoContent();
        $this->audit('vocab_station.removed');
        $this->assertSame(3, VocabWord::query()->whereIn('public_id', $ids)->count());
        $this->assertSame([$b], array_column($this->getJson(self::URL."/packs/{$pack->public_id}")->json('data.stations'), 'id'));
        $this->getJson(self::URL."/packs/{$pack->public_id}")->assertJsonPath('data.stations_count', 1);
        // Adding the topic again restores the station with its words.
        $back = $this->postJson(self::URL."/packs/{$pack->public_id}/stations", ['topic' => 'office'])->assertCreated()->assertJsonPath('data.words_count', 3)->json('data.id');
        $this->assertSame($a, $back);
    }

    public function test_removing_a_station_learners_started_needs_confirm(): void
    {
        $pack = $this->pack(['status' => PackStatus::PUBLISHED]);
        $station = $this->station($pack, 'office');
        $this->started($station, 3);
        $this->getJson(self::URL."/packs/{$pack->public_id}")->assertJsonPath('data.learners_started', 3)->assertJsonPath('data.stations.0.learners_started', 3);
        $this->deleteJson(self::URL."/stations/$station")->assertStatus(409)->assertJsonPath('reason', 'station_confirm_required')->assertJsonPath('learners_started', 3);
        $this->assertNotSame(VocabDeckStatus::ARCHIVED, VocabDeck::query()->where('public_id', $station)->firstOrFail()->status);
        $this->deleteJson(self::URL."/stations/$station", ['confirm' => true])->assertNoContent();
        $this->assertSame(VocabDeckStatus::ARCHIVED, VocabDeck::query()->where('public_id', $station)->firstOrFail()->status);
        $this->assertSame(3, DB::table('vocab_deck_steps')->count()); // step rows are kept
    }

    // --- station words ---

    public function test_words_are_attached_created_reported_and_a_word_lives_once_per_pack(): void
    {
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        $b = $this->station($pack, 'meetings');
        [$one, $two] = $this->bankWords(2, 'bank');

        $this->postJson(self::URL."/stations/$a/words", ['word_id' => $one])->assertCreated()->assertJsonPath('data.attached.0.id', $one);
        $this->audit('vocab_station.word_added');
        // The same word in another station of the pack: 409 naming that station.
        $this->postJson(self::URL."/stations/$b/words", ['word_id' => $one])->assertStatus(409)->assertJsonPath('reason', 'word_in_pack')->assertJsonPath('station.id', $a);

        // A new word is created in the bank; one that exists (same spelling + pos) is attached and reported.
        $created = $this->postJson(self::URL."/stations/$a/words", $this->newWord('invoice'))->assertCreated()->assertJsonPath('data.created.0.word', 'invoice')->json('data.created.0.id');
        $word = VocabWord::query()->where('public_id', $created)->firstOrFail();
        $this->assertSame(0, $word->topics()->count());
        $this->assertNull($word->band_min);
        $this->audit('vocab_word.created');
        $this->postJson(self::URL."/stations/$b/words", $this->newWord('Invoice'))->assertStatus(409)->assertJsonPath('reason', 'word_in_pack');
        $this->assertSame(1, VocabWord::query()->where('headword_key', 'invoice')->count());

        // Bulk reports created, attached and skipped; nothing aborts.
        $res = $this->postJson(self::URL."/stations/$b/words/bulk", ['word_ids' => [$one, $two, str_repeat('Z', 26)], 'words' => [$this->newWord('invoice'), $this->newWord('agenda')]])->assertCreated();
        $res->assertJsonPath('data.created.0.word', 'agenda');
        $this->assertSame([$two], array_column($res->json('data.attached'), 'id'));
        $this->assertEqualsCanonicalizing(['word_in_pack', 'word_in_pack', 'word_not_found'], array_column($res->json('data.skipped'), 'reason'));
        $this->assertSame(1, VocabWord::query()->where('headword_key', 'agenda')->count());
        $this->postJson(self::URL."/stations/$a/words", ['word_id' => $one])->assertCreated()->assertJsonPath('data.skipped.0.reason', 'already_in_station');

        $this->postJson(self::URL."/stations/$a/words", [])->assertStatus(422)->assertJsonValidationErrors(['word', 'part_of_speech']);
        $this->postJson(self::URL."/stations/$a/words", ['word_id' => $one] + $this->newWord('x'))->assertStatus(422);
        $this->postJson(self::URL."/stations/$a/words/bulk", [])->assertStatus(422);
    }

    public function test_removing_a_word_keeps_the_bank_word_and_the_learners_row_and_moving_is_inside_the_pack(): void
    {
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        $b = $this->station($pack, 'meetings');
        $other = $this->pack();
        $c = $this->station($other, 'travel');
        [$w1, $w2] = $this->bankWords(2);
        $this->attach($a, [$w1, $w2])->assertCreated();
        $word = VocabWord::query()->where('public_id', $w1)->firstOrFail();
        $saved = UserWord::factory()->create(['user_id' => $this->learner->id, 'word_id' => $word->id, 'term' => $word->headword, 'term_key' => $word->headword_key, 'pos' => $word->pos]);

        // The same word in a station of ANOTHER pack: allowed, and the learner still has one row for it.
        $this->attach($c, [$w1])->assertCreated()->assertJsonPath('data.attached.0.id', $w1);
        $this->assertSame(1, UserWord::query()->where('word_id', $word->id)->count());
        $this->getJson(self::URL."/packs/{$pack->public_id}")->assertJsonPath('data.stations.0.words.0.also_in.0.id', $other->public_id);

        $this->postJson(self::URL."/stations/$a/words/$w1/move", ['to_station' => $b])->assertNoContent();
        $this->audit('vocab_station.word_moved');
        $this->assertSame(['w02'], $this->stationWords($pack, $a));
        $this->assertSame(['w01'], $this->stationWords($pack, $b));
        $this->postJson(self::URL."/stations/$b/words/$w1/move", ['to_station' => $c])->assertStatus(422)->assertJsonPath('reason', 'invalid_station');
        $this->postJson(self::URL."/stations/$b/words/$w1/move", ['to_station' => $b])->assertStatus(422)->assertJsonPath('reason', 'invalid_station');
        $this->postJson(self::URL."/stations/$a/words/$w1/move", ['to_station' => $b])->assertStatus(409)->assertJsonPath('reason', 'word_not_in_station');

        $this->deleteJson(self::URL."/stations/$b/words/$w1")->assertNoContent();
        $this->audit('vocab_station.word_removed');
        $this->assertSame([], $this->stationWords($pack, $b));
        $this->assertNotNull($word->fresh());
        $this->assertSame(['w01'], $this->stationWords($other, $c));
        $this->assertNull($saved->fresh()->deleted_at);
        $this->deleteJson(self::URL."/stations/$b/words/$w1")->assertStatus(409);
    }

    public function test_station_words_are_reordered(): void
    {
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        [$w1, $w2, $w3] = $this->bankWords(3);
        $this->attach($a, [$w1, $w2, $w3])->assertCreated();
        $this->putJson(self::URL."/stations/$a/words/order", ['ids' => [$w3, $w1]])->assertNoContent();
        $this->assertSame(['w03', 'w01', 'w02'], $this->stationWords($pack, $a));
        $this->putJson(self::URL."/stations/$a/words/order", ['ids' => [$w3, str_repeat('Q', 26)]])->assertStatus(422)->assertJsonPath('reason', 'invalid_order');
    }

    public function test_the_word_bank_picker_searches_and_marks_words_in_the_pack(): void
    {
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        [$w1, $w2] = $this->bankWords(2, 'zeta');
        $this->attach($a, [$w1])->assertCreated();
        $this->word('alpha');

        $this->getJson(self::URL.'/words?q=zeta')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('meta.total', 2);
        $res = $this->getJson(self::URL.'/words?q=zeta&pack='.$pack->public_id)->assertOk();
        $this->assertSame($a, $res->json('data.0.station.id'));
        $this->assertNull($res->json('data.1.station'));
        $this->getJson(self::URL.'/words?q=zeta&pack='.$pack->public_id.'&not_in_pack=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $w2);
        $this->getJson(self::URL.'/words?type=toeic')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson(self::URL.'/words?per_page=51')->assertStatus(422);
    }

    // --- topic-less words keep working in the shared word endpoints ---

    public function test_a_word_without_a_topic_can_be_edited_and_deleted_and_level_is_optional(): void
    {
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        $id = $this->postJson(self::URL."/stations/$a/words", $this->newWord('invoice'))->assertCreated()->json('data.created.0.id');
        $this->putJson(self::URL."/words/$id", $this->newWord('invoice', ['vietnamese_meaning' => 'hoa don']))->assertOk()->assertJsonPath('data.vietnamese_meaning', 'hoa don');
        $this->audit('vocab_word.updated');
        $this->assertNull(VocabWord::query()->where('public_id', $id)->firstOrFail()->band_min);
        $this->deleteJson(self::URL."/words/$id")->assertNoContent();
        $this->assertSame([], $this->stationWords($pack, $a));
    }

    public function test_editing_an_ielts_word_does_not_drop_it_from_other_types(): void
    {
        $this->topic('education');
        $id = $this->postJson(self::URL.'/topics/education/words', ['level' => 'Basic'] + $this->newWord('school'))->assertCreated()->json('data.id');
        $pack = $this->pack();
        $a = $this->station($pack, 'office');
        $this->attach($a, [$id])->assertCreated();
        // Moving the word to another IELTS level re-places it; the TOEIC station keeps it.
        $this->putJson(self::URL."/words/$id", ['level' => 'Advanced'] + $this->newWord('school'))->assertOk();
        $this->assertSame(['school'], $this->stationWords($pack, $a));
        // Without a level the word stays where it is.
        $this->putJson(self::URL."/words/$id", $this->newWord('school', ['vietnamese_meaning' => 'truong']))->assertOk();
        $this->assertSame('ADVANCED', VocabDeckWord::query()->whereHas('word', fn ($q) => $q->where('public_id', $id))->whereHas('deck', fn ($q) => $q->whereNotNull('ielts_level'))->first()->deck->ielts_level->value);
    }

    // --- distribution ---

    /** @return array{0: VocabPack, 1: list<string>, 2: list<string>} a pack with stations holding 12, 0 and 1 words */
    private function unevenPack(array $over = []): array
    {
        $pack = $this->pack($over);
        $stations = [$this->station($pack, 'office'), $this->station($pack, 'meetings'), $this->station($pack, 'travel')];
        $words = $this->bankWords(13);
        $this->attach($stations[0], array_slice($words, 0, 12))->assertCreated();
        $this->attach($stations[2], array_slice($words, 12))->assertCreated();

        return [$pack, $stations, $words];
    }

    public function test_rebalance_dry_run_previews_and_writes_nothing(): void
    {
        [$pack, $stations] = $this->unevenPack();
        $before = DB::table('vocab_deck_words')->orderBy('id')->get()->all();
        $res = $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['dry_run' => true])->assertOk()
            ->assertJsonPath('data.dry_run', true)->assertJsonPath('data.applied', false)->assertJsonPath('data.words_total', 13);
        $this->assertSame([5, 4, 4], array_column($res->json('data.stations'), 'after'));
        $this->assertSame([12, 0, 1], array_column($res->json('data.stations'), 'before'));
        $this->assertSame([-7, 4, 3], array_column($res->json('data.stations'), 'change'));
        $this->assertSame(7, $res->json('data.moved_count'));
        $this->assertEquals($before, DB::table('vocab_deck_words')->orderBy('id')->get()->all());
        $this->assertNull(AuditLog::query()->where('action', 'vocab_pack.distributed')->first());
    }

    public function test_rebalance_splits_evenly_keeps_order_and_is_audited(): void
    {
        [$pack, $stations] = $this->unevenPack();
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", [])->assertOk()->assertJsonPath('data.applied', true)->assertJsonPath('data.confirm_required', false);
        $this->audit('vocab_pack.distributed');
        $this->assertSame(['w01', 'w02', 'w03', 'w04', 'w05'], $this->stationWords($pack, $stations[0]));
        $this->assertSame(['w06', 'w07', 'w08', 'w09'], $this->stationWords($pack, $stations[1]));
        $this->assertSame(['w10', 'w11', 'w12', 'w13'], $this->stationWords($pack, $stations[2]));
        // A second run has nothing to move.
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", [])->assertOk()->assertJsonPath('data.moved_count', 0)->assertJsonPath('data.applied', false);
    }

    public function test_rebalance_of_a_started_published_pack_needs_confirm_and_can_leave_stations_out(): void
    {
        [$pack, $stations] = $this->unevenPack(['status' => PackStatus::PUBLISHED]);
        $this->started($stations[0], 2);
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['dry_run' => true])->assertOk()->assertJsonPath('data.confirm_required', true)->assertJsonPath('data.learners_started', 2);
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", [])->assertStatus(409)->assertJsonPath('reason', 'rebalance_confirm_required');
        $this->assertCount(12, $this->stationWords($pack, $stations[0]));
        // Only the first two stations take part: 12 words over 2 stations.
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['confirm' => true, 'stations' => [$stations[0], $stations[1]]])->assertOk()->assertJsonPath('data.applied', true);
        $this->assertCount(6, $this->stationWords($pack, $stations[0]));
        $this->assertCount(6, $this->stationWords($pack, $stations[1]));
        $this->assertSame(['w13'], $this->stationWords($pack, $stations[2]));
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['stations' => [str_repeat('Z', 26)]])->assertStatus(422)->assertJsonPath('reason', 'invalid_station');
    }

    public function test_a_draft_pack_needs_no_confirm_and_an_empty_pack_has_no_stations_to_fill(): void
    {
        $pack = $this->pack();
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", [])->assertStatus(422)->assertJsonPath('reason', 'pack_has_no_stations');
        $this->postJson(self::URL."/packs/{$pack->public_id}/words/bulk", ['words' => [$this->newWord('invoice')], 'distribute' => true])->assertStatus(422)->assertJsonPath('reason', 'pack_has_no_stations');
        $this->assertNull(VocabWord::query()->where('headword_key', 'invoice')->first());
        $this->postJson(self::URL."/packs/{$pack->public_id}/words/bulk", ['words' => [$this->newWord('invoice')]])->assertStatus(422)->assertJsonValidationErrors('distribute');
    }

    public function test_append_fills_the_smallest_stations_first_and_words_per_station_only_reports(): void
    {
        [$pack, $stations, $words] = $this->unevenPack();
        $new = $this->bankWords(3, 'n');
        $res = $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['mode' => 'append', 'word_ids' => [...$new, $words[0]], 'dry_run' => true])->assertOk();
        $this->assertSame([12, 2, 2], array_column($res->json('data.stations'), 'after'));
        $this->assertSame('word_in_pack', $res->json('data.skipped.0.reason'));
        $this->assertSame(0, DB::table('vocab_deck_words')->whereIn('word_id', VocabWord::query()->whereIn('public_id', $new)->pluck('id'))->count());
        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['mode' => 'append'])->assertStatus(422)->assertJsonValidationErrors('word_ids');

        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['mode' => 'append', 'word_ids' => $new, 'words_per_station' => 5])->assertOk()
            ->assertJsonPath('data.stations_needed', 4)->assertJsonPath('data.applied', false);
        $this->assertSame(13, DB::table('vocab_deck_words')->whereIn('deck_id', VocabDeck::query()->where('pack_id', $pack->id)->pluck('id'))->count());

        $this->postJson(self::URL."/packs/{$pack->public_id}/distribute", ['mode' => 'append', 'word_ids' => $new])->assertOk()->assertJsonPath('data.applied', true);
        // Smallest first, ties to the earlier station: n01 and n02 go to the empty station, n03 to the one with one word.
        $this->assertSame(['n01', 'n02'], $this->stationWords($pack, $stations[1]));
        $this->assertSame(['w13', 'n03'], $this->stationWords($pack, $stations[2]));
    }

    public function test_pack_level_intake_creates_words_and_spreads_them(): void
    {
        $pack = $this->pack();
        $stations = [$this->station($pack, 'office'), $this->station($pack, 'meetings')];
        $res = $this->postJson(self::URL."/packs/{$pack->public_id}/words/bulk", ['distribute' => true, 'words' => [$this->newWord('invoice'), $this->newWord('agenda'), $this->newWord('budget')]])->assertCreated();
        $this->assertCount(3, $res->json('data.created'));
        $this->assertSame(['invoice', 'budget'], $this->stationWords($pack, $stations[0]));
        $this->assertSame(['agenda'], $this->stationWords($pack, $stations[1]));
        $this->audit('vocab_pack.distributed');
    }

    // --- AI draft by station ---

    public function test_ai_drafts_for_a_station_use_the_type_prompt_exclude_its_words_and_save_nothing(): void
    {
        config(['exam.writing.ai.enabled' => true, 'exam.writing.ai.provider' => 'openai', 'services.openai.key' => 'sk-test-ABCDEFGH12345']);
        $pack = $this->pack();
        $station = $this->station($pack, 'office');
        $this->attach($station, [$this->word('invoice')->public_id])->assertCreated();
        $prompt = null;
        Http::fake(function (Request $r) use (&$prompt) {
            $prompt = $r->data()['messages'][0]['content'] ?? json_encode($r->data());

            return Http::response(['choices' => [['message' => ['content' => json_encode(['words' => [$this->newWord('agenda'), $this->newWord('budget', ['part_of_speech' => 'Not Valid!'])]])], 'finish_reason' => 'stop']]]);
        });
        $words = VocabWord::query()->count();

        $res = $this->postJson(self::URL.'/ai/words/draft', ['station' => $station, 'count' => 2])->assertOk();
        $this->assertSame('agenda', $res->json('data.drafts.0.word'));
        $this->assertNull($res->json('data.drafts.0.level'));
        $this->assertSame(1, $res->json('data.dropped.invalid'));
        $this->assertStringContainsString('TOEIC', $prompt);
        $this->assertStringContainsString('<exclude>invoice</exclude>', $prompt);
        $this->assertStringContainsString('<topic>Office</topic>', $prompt);
        $this->assertSame($words, VocabWord::query()->count()); // nothing is saved

        $this->postJson(self::URL.'/ai/words/draft', ['count' => 2])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['pack' => $pack->public_id, 'count' => 2])->assertStatus(422);
        $this->postJson(self::URL.'/ai/words/draft', ['pack' => $pack->public_id, 'topic_slug' => 'office', 'count' => 2])->assertOk();
        $this->postJson(self::URL.'/ai/words/draft', ['station' => 'nope', 'count' => 2])->assertStatus(422);
    }
}
