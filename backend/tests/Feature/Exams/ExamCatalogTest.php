<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\ExamSet;
use Illuminate\Support\Facades\DB;

/** ADR-018 catalog metadata: cover image URL, first publication, "new" label and the `newest` sort. */
class ExamCatalogTest extends AttemptTestCase
{
    public function test_catalog_items_carry_thumbnail_url_first_published_at_and_is_new(): void
    {
        $this->travelTo('2026-12-06 10:00:00');
        $set = $this->makeExam(ExamMode::PART_TEST);
        $set->forceFill(['first_published_at' => now()->subDays(2), 'thumbnail_path' => 'exam-thumbnails/'.$set->public_id.'-'.str_repeat('a', 32).'.png'])->save();
        $user = $this->student();

        $item = $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data.0');
        $this->assertSame(url('storage/exam-thumbnails/'.$set->public_id.'-'.str_repeat('a', 32).'.png'), $item['thumbnail_url']);
        $this->assertSame('2026-12-04T10:00:00+00:00', $item['first_published_at']);
        $this->assertTrue($item['is_new']);

        $detail = $this->actingAs($user)->getJson("/api/v1/exams/{$set->slug}")->assertOk();
        $detail->assertJsonPath('data.thumbnail_url', $item['thumbnail_url'])->assertJsonPath('data.is_new', true);

        $set->forceFill(['thumbnail_path' => null, 'first_published_at' => null])->save();
        $item = $this->actingAs($user)->getJson('/api/v1/exams')->json('data.0');
        $this->assertNull($item['thumbnail_url']);
        $this->assertNull($item['first_published_at']);
        $this->assertFalse($item['is_new']);
    }

    public function test_part_filter_keeps_only_sets_with_a_part_labelled_that_number(): void
    {
        $this->makeExam(ExamMode::PART_TEST, [], 'part-one');
        $two = $this->makeExam(ExamMode::PART_TEST, [], 'part-two');
        DB::table('exam_parts')
            ->whereIn('exam_section_id', $two->currentVersion->sections()->pluck('id'))->update(['label' => 'Part 2']);
        $user = $this->student();
        $slugs = fn (string $q) => collect($this->actingAs($user)->getJson('/api/v1/exams?'.$q)->assertOk()->json('data'))->pluck('slug')->all();

        $this->assertSame(['part-one'], $slugs('part=1'));
        $this->assertSame(['part-two'], $slugs('part=2'));
        $this->assertSame([], $slugs('part=3'));
        $this->assertEqualsCanonicalizing(['part-one', 'part-two'], $slugs(''));
        $this->actingAs($user)->getJson('/api/v1/exams?part=5')->assertStatus(422);

        $item = $this->actingAs($user)->getJson('/api/v1/exams?part=2')->json('data.0');
        $this->assertSame(['Part 2'], $item['parts']);
        $this->assertNotEmpty($item['question_types']);
        $this->assertSame(array_values(array_unique($item['question_types'])), $item['question_types']);
    }

    public function test_is_new_lasts_exactly_new_badge_days(): void
    {
        $this->travelTo('2026-12-06 10:00:00');
        $set = $this->makeExam(ExamMode::PART_TEST);
        $set->forceFill(['first_published_at' => '2026-12-06 10:00:00'])->save();
        $user = $this->student();
        $isNew = fn () => $this->actingAs($user)->getJson('/api/v1/exams')->assertOk()->json('data.0.is_new');

        $this->travelTo('2026-12-13 10:00:00'); // exactly 7 days later
        $this->assertTrue($isNew());
        $this->travelTo('2026-12-13 10:00:01');
        $this->assertFalse($isNew());

        config(['exam.new_badge_days' => 10]);
        $this->assertTrue($isNew());
    }

    public function test_sort_newest_orders_by_first_publication_then_id_and_title_stays_the_default(): void
    {
        $this->makeExam(ExamMode::PART_TEST, slug: 'b-old');
        $old = $this->set;
        $old->forceFill(['title' => 'B old', 'first_published_at' => now()->subDays(20)])->save();
        $this->makeExam(ExamMode::PART_TEST, slug: 'c-new');
        $this->set->forceFill(['title' => 'C new', 'first_published_at' => now()->subDay()])->save();
        $this->makeExam(ExamMode::PART_TEST, slug: 'a-mid');
        $this->set->forceFill(['title' => 'A mid', 'first_published_at' => now()->subDays(5)])->save();
        $this->makeExam(ExamMode::PART_TEST, slug: 'd-tie');
        $this->set->forceFill(['title' => 'D tie', 'first_published_at' => ExamSet::query()->where('slug', 'a-mid')->value('first_published_at')])->save();
        $user = $this->student();
        $slugs = fn (string $query) => array_column($this->actingAs($user)->getJson('/api/v1/exams'.$query)->assertOk()->json('data'), 'slug');

        $this->assertSame(['a-mid', 'b-old', 'c-new', 'd-tie'], $slugs(''));
        $this->assertSame(['a-mid', 'b-old', 'c-new', 'd-tie'], $slugs('?sort=title'));
        $this->assertSame(['c-new', 'd-tie', 'a-mid', 'b-old'], $slugs('?sort=newest'));
        $this->assertSame(['c-new', 'd-tie', 'a-mid', 'b-old'], $slugs('?sort=newest&kind=PART_TEST'));
        $this->actingAs($user)->getJson('/api/v1/exams?sort=popular')->assertStatus(422)->assertJsonValidationErrors('sort');
    }
}
