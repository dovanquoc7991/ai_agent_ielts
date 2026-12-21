<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\VocabDeck;
use App\Models\VocabDeckStep;
use App\Models\VocabDeckWord;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use App\Models\VocabWord;

class VocabularyGroupsApiTest extends VocabularyTestCase
{
    private const BASE = '/api/v1/vocabulary';

    private function pack(VocabGroup $g, array $over = [], bool $published = true): VocabPack
    {
        $f = VocabPack::factory();

        return ($published ? $f->published() : $f)->create($over + ['group_id' => $g->id]);
    }

    private function station(VocabPack $p, int $words, array $over = []): VocabDeck
    {
        $topic = VocabTopic::factory()->create();
        $deck = VocabDeck::factory()->create($over + ['status' => 'PUBLISHED', 'pack_id' => $p->id, 'topic_id' => $topic->id, 'title' => $topic->name_en]);
        foreach (VocabWord::factory()->count($words)->create(['status' => 'PUBLISHED']) as $i => $w) {
            VocabDeckWord::create(['deck_id' => $deck->id, 'word_id' => $w->id, 'position' => $i + 1]);
        }

        return $deck;
    }

    private function step(User $u, VocabDeck $d, string $kind, int $n): void
    {
        VocabDeckStep::create(['user_id' => $u->id, 'deck_id' => $d->id, 'kind' => $kind, 'number' => $n, 'best_correct' => 1, 'total' => 1, 'completed_at' => now()]);
    }

    public function test_guest_is_401(): void
    {
        $this->getJson(self::BASE.'/groups')->assertStatus(401);
        $this->getJson(self::BASE.'/groups/x/packs')->assertStatus(401);
        $this->getJson(self::BASE.'/groups/x/packs/y/journey')->assertStatus(401);
    }

    public function test_groups_progress_sums_over_published_packs_and_coming_soon_is_derived(): void
    {
        $g = VocabGroup::factory()->create(['slug' => 'ielts-x']);
        $empty = VocabGroup::factory()->create(['slug' => 'toeic-x']);
        VocabGroup::factory()->create(['slug' => 'hidden-x', 'visible' => false]);
        $this->pack($empty, [], false); // draft pack only
        $p1 = $this->pack($g);
        $p2 = $this->pack($g);
        $draft = $this->pack($g, [], false);
        $a = $this->station($p1, 5);  // 2 steps (S1, Q1)
        $this->station($p2, 12);      // S1 (1-12), Q1 = 2 steps
        $this->station($draft, 5);
        $this->station($p1, 5, ['status' => 'ARCHIVED']);
        $this->station($p2, 5, ['topic_id' => $a->topic_id]); // the same topic in the other pack: one topic
        $this->step($this->learner, $a, 'SESSION', 1);

        $data = $this->actingAs($this->learner)->getJson(self::BASE.'/groups')->assertOk()->json('data');
        $by = collect($data)->keyBy('slug');

        // The backfill migration also seeds ielts, toeic and conversation; hidden types are never returned.
        $this->assertNull($by->get('hidden-x'));
        $this->assertSame(2, $by['ielts-x']['packs_count']);
        $this->assertSame(2, $by['ielts-x']['topics_count']);
        $this->assertFalse($by['ielts-x']['coming_soon']);
        $this->assertSame(['steps_done' => 1, 'steps_total' => 6, 'percent' => 16], $by['ielts-x']['progress']);
        $this->assertTrue($by['toeic-x']['coming_soon']);
        $this->assertSame(0, $by['toeic-x']['packs_count']);
        $this->assertSame(0, $by['toeic-x']['topics_count']);
    }

    public function test_pack_cards_have_counts_new_flag_and_learners_started(): void
    {
        $g = VocabGroup::factory()->create(['slug' => 't1']);
        $old = $this->pack($g, ['difficulty' => 1, 'slug' => 'old']);
        $old->forceFill(['created_at' => now()->subDays(30)])->save();
        $new = $this->pack($g, ['difficulty' => 2, 'slug' => 'new']);
        $d = $this->station($new, 10);
        $this->station($old, 4);
        $this->step($this->learner, $d, 'SESSION', 1);
        $this->step(User::factory()->create(), $d, 'SESSION', 1);

        $r = $this->actingAs($this->learner)->getJson(self::BASE.'/groups/t1/packs')->assertOk();

        $this->assertSame('new', $r->json('data.current_pack'));
        $cards = collect($r->json('data.packs'))->keyBy('slug');
        $this->assertSame(['old', 'new'], $cards->keys()->all());
        $this->assertFalse($cards['old']['is_new']);
        $this->assertTrue($cards['new']['is_new']);
        $this->assertSame(2, $cards['new']['learners_started']);
        $this->assertSame(0, $cards['old']['learners_started']);
        $this->assertSame(10, $cards['new']['words_count']);
        $this->assertSame(1, $cards['new']['stations_count']);
        $this->assertSame(50, $cards['new']['progress']['percent']);
    }

    public function test_journey_lists_stations_with_progress_and_current(): void
    {
        $g = VocabGroup::factory()->create(['slug' => 't2']);
        $p = $this->pack($g, ['slug' => 'p']);
        $this->pack($g, ['slug' => 'q']); // no stations: hidden
        $a = $this->station($p, 5, ['position' => 1, 'title_vi' => 'Tieu de']);
        $b = $this->station($p, 5, ['position' => 2]);
        $this->station($p, 0, ['position' => 3]); // no words: hidden
        $this->step($this->learner, $a, 'SESSION', 1);
        $this->step($this->learner, $a, 'QUIZ', 1);

        $r = $this->actingAs($this->learner)->getJson(self::BASE.'/groups/t2/packs/p/journey')->assertOk();

        $this->assertSame([$a->public_id, $b->public_id], array_column($r->json('data.stations'), 'id'));
        $this->assertSame('Tieu de', $r->json('data.stations.0.title_vi'));
        $this->assertSame('COMPLETED', $r->json('data.stations.0.status'));
        $this->assertSame('NOT_STARTED', $r->json('data.stations.1.status'));
        $this->assertSame($a->public_id, $r->json('data.current_station')); // practised last
        $this->assertSame(50, $r->json('data.pack.progress.percent'));
        $this->assertSame(['p'], array_column($r->json('data.packs'), 'slug'));
    }

    public function test_unknown_draft_hidden_and_foreign_packs_are_404(): void
    {
        $g = VocabGroup::factory()->create(['slug' => 't3']);
        $other = VocabGroup::factory()->create(['slug' => 't4']);
        $draft = $this->pack($g, ['slug' => 'dr'], false);
        $this->station($draft, 5);
        $live = $this->pack($g, ['slug' => 'live']);
        $this->station($live, 5);
        VocabGroup::factory()->create(['slug' => 'hid', 'visible' => false]);
        $this->actingAs($this->learner);

        $this->getJson(self::BASE.'/groups/t3/packs/dr/journey')->assertStatus(404);
        $this->getJson(self::BASE.'/groups/t3/packs/nope/journey')->assertStatus(404);
        $this->getJson(self::BASE.'/groups/t4/packs/live/journey')->assertStatus(404);
        $this->getJson(self::BASE.'/groups/nope/packs')->assertStatus(404);
        $this->getJson(self::BASE.'/groups/hid/packs')->assertStatus(404);
        $this->getJson(self::BASE.'/groups/t3/packs/live/journey')->assertOk();
        $this->assertNotNull($other);
    }

    public function test_deck_detail_carries_pack_and_group_and_roadmap_adapter_is_unchanged(): void
    {
        $g = VocabGroup::factory()->create(['slug' => 't5']);
        $p = $this->pack($g, ['slug' => 'pp']);
        $d = $this->station($p, 5);
        $d->forceFill(['ielts_level' => 'BASIC'])->save();

        $this->actingAs($this->learner);
        $deck = $this->getJson(self::BASE.'/decks/'.$d->public_id)->assertOk();
        $this->assertSame('pp', $deck->json('data.pack'));
        $this->assertSame('t5', $deck->json('data.group'));

        $map = $this->getJson(self::BASE.'/roadmap')->assertOk()->json('data');
        $this->assertSame(['BASIC', 'FUNDAMENTAL', 'ADVANCED'], array_column($map['levels'], 'level'));
        $this->assertSame($d->public_id, $map['levels'][0]['stages'][0]['id']);
        $this->assertArrayHasKey('title_vi', $map['levels'][0]['stages'][0]);
    }
}
