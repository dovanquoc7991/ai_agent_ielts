<?php

namespace Tests\Feature\QuestionBank;

use App\Models\ExamSet;
use App\Models\Passage;
use App\Models\User;

/** Full Reading/Listening tests composed from existing published parts (POST /admin/exam-sets/compose, GET /admin/exam-parts). */
class ExamComposeTest extends QuestionBankTestCase
{
    /** A PUBLISHED PART_TEST set labelled "Part $n". */
    private function partSet(int $n, string $skill = 'READING', bool $publish = true, string $module = 'ACADEMIC'): ExamSet
    {
        $listening = $skill === 'LISTENING';
        $passage = $listening ? $this->listeningPassage() : Passage::factory()->create();
        $group = $this->readyGroup($listening ? ['skill' => 'LISTENING', 'passage_id' => $passage->id] : []);
        $set = $this->newSet(['title' => "$skill part $n", 'skill' => $skill, 'module' => $module]);
        $this->putVersion($set, ['allowed_modes' => ['PART_TEST'], 'sections' => [[
            'skill' => $skill, 'title' => ucfirst(strtolower($skill)),
            'parts' => [['label' => "Part $n", 'passage_id' => $passage->public_id, 'items' => [['question_group_id' => $group->public_id]]]],
        ]]])->assertOk();
        if ($publish) {
            $this->publish($set)->assertOk();
        }

        return $set;
    }

    private function body(array $sets, array $over = []): array
    {
        $parts = [];
        foreach ($sets as $n => $set) {
            $parts[] = ['part_number' => $n, 'exam_set_id' => $set->public_id];
        }

        return $over + ['title' => 'Full reading 1', 'skill' => 'READING', 'parts' => $parts];
    }

    public function test_composes_full_reading_with_continuous_numbering_and_student_flow_resolves_it(): void
    {
        $sets = [1 => $this->partSet(1), 2 => $this->partSet(2), 3 => $this->partSet(3)];
        $res = $this->postJson(self::BASE.'/exam-sets/compose', $this->body($sets))->assertCreated();
        $this->assertSame('SKILL_TEST', $res->json('data.kind'));
        $full = ExamSet::query()->where('public_id', $res->json('data.id'))->firstOrFail();

        $this->publish($full)->assertOk();
        $version = $full->fresh()->currentVersion->load('sections.parts.items');
        $this->assertSame(['Part 1', 'Part 2', 'Part 3'], $version->sections[0]->parts->pluck('label')->all());
        $starts = $version->sections[0]->parts->flatMap->items->pluck('number_start')->all();
        $this->assertSame([1, 4, 7], $starts); // 3 questions per part, numbered across parts
        $this->audit('exam_set.composed');
    }

    public function test_parts_listing_filters_and_marks_composable(): void
    {
        $this->partSet(2);
        $this->partSet(2, publish: false);
        $this->partSet(1);

        $all = $this->getJson(self::BASE.'/exam-parts?skill=READING&part_number=2')->assertOk();
        $this->assertSame(2, $all->json('meta.total'));
        $ok = $this->getJson(self::BASE.'/exam-parts?skill=READING&part_number=2&composable=1')->assertOk();
        $this->assertSame(1, $ok->json('meta.total'));
        $this->assertTrue($ok->json('data.0.composable'));
        $this->assertSame(2, $ok->json('data.0.part_number'));
    }

    public function test_rejects_duplicate_missing_and_mismatched_parts(): void
    {
        $p1 = $this->partSet(1);
        $p2 = $this->partSet(2);
        $p3 = $this->partSet(3);
        $post = fn (array $b) => $this->postJson(self::BASE.'/exam-sets/compose', $b);

        $post(['title' => 'Full', 'skill' => 'READING', 'parts' => [
            ['part_number' => 1, 'exam_set_id' => $p1->public_id], ['part_number' => 1, 'exam_set_id' => $p2->public_id],
        ]])->assertStatus(422)->assertJsonPath('reason', 'part_number_duplicate');
        $post($this->body([1 => $p1, 2 => $p2]))->assertStatus(422)->assertJsonPath('reason', 'part_number_missing');
        $post($this->body([1 => $p2, 2 => $p1, 3 => $p3]))->assertStatus(422)->assertJsonPath('reason', 'part_number_mismatch');
        $post($this->body([1 => $p1, 2 => $p2, 3 => $p3, 4 => $p3], ['skill' => 'LISTENING']))->assertStatus(422)->assertJsonPath('reason', 'part_skill_mismatch');
        $this->assertSame(0, ExamSet::query()->where('kind', 'SKILL_TEST')->count());
    }

    public function test_unpublished_part_is_a_409_and_non_admin_is_refused(): void
    {
        $sets = [1 => $this->partSet(1), 2 => $this->partSet(2, publish: false), 3 => $this->partSet(3)];
        $this->postJson(self::BASE.'/exam-sets/compose', $this->body($sets))->assertStatus(409)->assertJsonPath('reason', 'part_not_composable');

        $this->actingAs(User::factory()->create());
        $this->postJson(self::BASE.'/exam-sets/compose', $this->body($sets))->assertForbidden();
        $this->getJson(self::BASE.'/exam-parts')->assertForbidden();
    }

    public function test_full_listening_with_part_audio_or_a_new_full_audio(): void
    {
        $sets = [1 => $this->partSet(1, 'LISTENING'), 2 => $this->partSet(2, 'LISTENING'), 3 => $this->partSet(3, 'LISTENING'), 4 => $this->partSet(4, 'LISTENING')];
        $base = $this->body($sets, ['skill' => 'LISTENING', 'title' => 'Full listening']);

        $parts = $this->postJson(self::BASE.'/exam-sets/compose', $base + ['audio' => ['mode' => 'PARTS']])->assertCreated();
        $this->assertNull(ExamSet::query()->where('public_id', $parts->json('data.id'))->first()->versions[0]->sections[0]->config);

        $this->postJson(self::BASE.'/exam-sets/compose', $base + ['audio' => ['mode' => 'FULL', 'asset_id' => str_repeat('0', 26)]])
            ->assertStatus(422)->assertJsonPath('reason', 'audio_invalid');

        $asset = $this->postJson(self::BASE.'/media', ['file' => $this->audioUpload('full.mp3'), 'kind' => 'AUDIO', 'confirm_original' => true])->assertCreated()->json('data.id');
        $full = $this->postJson(self::BASE.'/exam-sets/compose', ['title' => 'Full listening 2'] + $base + ['audio' => ['mode' => 'FULL', 'asset_id' => $asset]])->assertCreated();
        $set = ExamSet::query()->where('public_id', $full->json('data.id'))->firstOrFail();
        $this->assertSame($asset, $set->versions[0]->sections[0]->config['audio']['full_asset_id']);
        $this->publish($set)->assertOk();
        $this->deleteJson(self::BASE."/media/$asset")->assertStatus(409)->assertJsonPath('reason', 'media_in_use');
    }
}
