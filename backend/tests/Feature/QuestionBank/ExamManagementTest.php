<?php

namespace Tests\Feature\QuestionBank;

use App\Enums\QuestionType;
use App\Models\AuditLog;
use App\Models\ExamItem;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionGroup;
use Illuminate\Support\Facades\Storage;

class ExamManagementTest extends QuestionBankTestCase
{
    private const SETS = self::BASE.'/exam-sets';

    /** All messages of a 422 publish response as one string, for substring assertions. */
    private function issueText($res): string
    {
        return implode("\n", collect($res->json('errors'))->flatten()->all());
    }

    private function assertPublishBlocked($res, string $needle): void
    {
        $res->assertStatus(422)->assertJsonPath('code', 'validation_failed')->assertJsonPath('reason', 'publish_validation_failed');
        $this->assertStringContainsString($needle, $this->issueText($res));
    }

    // ---- sets and versions -----------------------------------------------------------------------------------

    public function test_creating_a_set_creates_draft_version_one(): void
    {
        $res = $this->postJson(self::SETS, ['title' => 'Cambridge-style Reading 1', 'kind' => 'PART_TEST', 'skill' => 'READING', 'module' => 'ACADEMIC'])->assertCreated();
        $res->assertJsonPath('data.slug', 'cambridge-style-reading-1')->assertJsonPath('data.status', 'DRAFT')
            ->assertJsonPath('data.versions.0.version', 1)->assertJsonPath('data.versions.0.status', 'DRAFT')->assertJsonPath('data.current_version', null);

        $set = ExamSet::first();
        $this->assertSame(['PART_TEST'], $set->versions->first()->allowed_modes);
        $this->assertSame($this->admin->id, $set->created_by);
        $this->assertNotNull($this->audit('exam_set.created', $set->id));

        $this->postJson(self::SETS, ['title' => 'Cambridge-style Reading 1', 'kind' => 'PART_TEST', 'skill' => 'READING', 'module' => 'ACADEMIC'])
            ->assertCreated()->assertJsonPath('data.slug', 'cambridge-style-reading-1-2');
        $this->postJson(self::SETS, ['title' => 'Another one', 'slug' => 'cambridge-style-reading-1', 'kind' => 'SKILL_TEST', 'skill' => 'READING', 'module' => 'BOTH'])
            ->assertStatus(422)->assertJsonValidationErrors('slug');
    }

    public function test_kind_and_skill_must_agree(): void
    {
        $this->postJson(self::SETS, ['title' => 'Full mock', 'kind' => 'FULL_MOCK', 'skill' => 'READING', 'module' => 'ACADEMIC'])->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->postJson(self::SETS, ['title' => 'Part test', 'kind' => 'PART_TEST', 'module' => 'ACADEMIC'])->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->postJson(self::SETS, ['title' => 'Full mock', 'kind' => 'FULL_MOCK', 'module' => 'ACADEMIC'])->assertCreated()->assertJsonPath('data.skill', null);
        $this->postJson(self::SETS, ['title' => 'x', 'kind' => 'NOPE', 'module' => 'ACADEMIC'])->assertStatus(422)->assertJsonValidationErrors(['title', 'kind']);
    }

    public function test_composition_is_replaced_by_reference_and_validated_while_drafting(): void
    {
        $set = $this->newSet();
        $passage = Passage::factory()->create();
        $a = $this->readyGroup(['title' => 'A']);
        $b = $this->readyGroup(['title' => 'B']);

        $res = $this->putVersion($set, [
            'allowed_modes' => ['SKILL_TEST', 'PART_TEST'], 'notes' => 'first cut',
            'sections' => $this->readingSections($passage, [$a, $b]),
        ])->assertOk();
        $res->assertJsonPath('data.sections.0.parts.0.items.1.group.id', $b->public_id)->assertJsonPath('data.sections.0.parts.0.passage.id', $passage->public_id)
            ->assertJsonPath('data.immutable', false)->assertJsonPath('data.sections.0.parts.0.items.0.number_start', null);

        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$b])])->assertOk()->assertJsonCount(1, 'data.sections.0.parts.0.items');
        $this->assertSame(1, ExamItem::count());
        $this->assertSame(2, QuestionGroup::count()); // references only: bank rows are never copied or removed

        // errors carry the path of the offending element
        $bad = $this->readingSections($passage, [$a]);
        $bad[0]['parts'][0]['items'][] = ['question_group_id' => str_repeat('A', 26)];
        $this->putVersion($set, ['sections' => $bad])->assertStatus(422)->assertJsonValidationErrors('sections.0.parts.0.items.1.question_group_id');

        $archived = $this->readyGroup(['status' => 'ARCHIVED']);
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$archived])])->assertStatus(422)->assertJsonValidationErrors('sections.0.parts.0.items.0.question_group_id');

        $listeningGroup = $this->readyGroup(['skill' => 'LISTENING']);
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$listeningGroup])])->assertStatus(422)->assertJsonValidationErrors('sections.0.parts.0.items.0.question_group_id');

        $this->putVersion($set, ['sections' => $this->readingSections($this->listeningPassage(), [$a])])->assertStatus(422)->assertJsonValidationErrors('sections.0.parts.0.passage_id');

        $this->putVersion($set, ['allowed_modes' => ['SKILL_TEST', 'SKILL_TEST']])->assertStatus(422);
        $this->putVersion($set, ['allowed_modes' => []])->assertStatus(422);
        $this->putVersion($set, ['config' => ['SKILL_TEST' => ['audio' => ['replay' => 'yes'], 'bogus' => ['x' => 1]], 'WEIRD' => []]])
            ->assertStatus(422)->assertJsonValidationErrors(['config.SKILL_TEST.audio.replay', 'config.SKILL_TEST.bogus.x', 'config.WEIRD']);
        $this->assertSame(1, ExamItem::count()); // failed updates changed nothing
    }

    // ---- publish ---------------------------------------------------------------------------------------------

    public function test_publish_numbers_items_freezes_content_and_switches_the_current_version(): void
    {
        $passage = Passage::factory()->create();
        $three = $this->readyGroup(['title' => 'Three'], 3);
        $two = $this->readyGroup(['title' => 'Two'], 2);
        $set = $this->newSet();
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$three, $two])])->assertOk();

        $res = $this->publish($set)->assertOk();
        $res->assertJsonPath('data.status', 'PUBLISHED')->assertJsonPath('data.immutable', true)->assertJsonPath('data.is_current', true)
            ->assertJsonPath('data.sections.0.parts.0.items.0.number_start', 1)->assertJsonPath('data.sections.0.parts.0.items.0.number_end', 3)
            ->assertJsonPath('data.sections.0.parts.0.items.1.number_start', 4)->assertJsonPath('data.sections.0.parts.0.items.1.number_end', 5);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $res->json('data.content_hash'));

        $version = ExamVersion::first();
        $this->assertSame($this->admin->id, $version->published_by);
        $this->assertNotNull($version->published_at);
        $this->assertNotNull($three->fresh()->frozen_at);
        $this->assertNotNull($two->fresh()->frozen_at);
        $this->assertNotNull($passage->fresh()->frozen_at);

        $set->refresh();
        $this->assertSame($version->id, $set->current_version_id);
        $this->assertSame('PUBLISHED', $set->status->value);
        $log = $this->audit('exam_version.published', $version->id);
        $this->assertSame($version->content_hash, $log->after['content_hash']);
        $this->assertSame($this->admin->id, $log->actor_id);
    }

    public function test_published_version_is_immutable(): void
    {
        $set = $this->publishableSet();
        $this->publish($set)->assertOk();
        $hash = ExamVersion::first()->content_hash;

        $this->putVersion($set, ['notes' => 'tamper'])->assertStatus(409)->assertJsonPath('reason', 'version_immutable');
        $this->putVersion($set, ['sections' => []])->assertStatus(409)->assertJsonPath('reason', 'version_immutable');
        $this->deleteJson(self::SETS."/{$set->public_id}/versions/1")->assertStatus(409)->assertJsonPath('reason', 'version_immutable');
        $this->publish($set)->assertStatus(409)->assertJsonPath('reason', 'already_published');
        $this->deleteJson(self::SETS."/{$set->public_id}")->assertStatus(409)->assertJsonPath('reason', 'exam_set_published');
        $this->patchJson(self::SETS."/{$set->public_id}", ['module' => 'GENERAL_TRAINING'])->assertStatus(409)->assertJsonPath('reason', 'exam_set_locked');
        $this->patchJson(self::SETS."/{$set->public_id}", ['title' => 'Renamed set'])->assertOk()->assertJsonPath('data.title', 'Renamed set');

        $this->assertSame($hash, ExamVersion::first()->fresh()->content_hash);
        $this->assertNull(ExamVersion::first()->notes);
        $this->assertSame(1, ExamItem::count());
    }

    public function test_editing_published_content_creates_a_new_version_and_the_old_one_is_unchanged(): void
    {
        $passage = Passage::factory()->create();
        $group = $this->readyGroup(['title' => 'Original'], 3);
        $set = $this->newSet();
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$group])])->assertOk();
        $this->publish($set)->assertOk();
        $v1 = ExamVersion::where('exam_set_id', $set->id)->where('version', 1)->firstOrFail();
        $v1Items = ExamItem::query()->whereHas('part.section', fn ($q) => $q->where('exam_version_id', $v1->id))->get()->map->getAttributes()->all();

        // New draft = clone of the published composition (same bank rows).
        $v2 = $this->postJson(self::SETS."/{$set->public_id}/versions")->assertCreated()
            ->assertJsonPath('data.version', 2)->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.sections.0.parts.0.items.0.group.id', $group->public_id)
            ->assertJsonPath('data.sections.0.parts.0.items.0.number_start', null);
        $this->postJson(self::SETS."/{$set->public_id}/versions")->assertStatus(409)->assertJsonPath('reason', 'draft_exists');

        // Editing the frozen group makes revision 2 ...
        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['title' => 'Edited']);
        $rev = $this->putJson(self::BASE."/question-groups/{$group->public_id}", $body)->assertCreated()
            ->assertJsonPath('data.status', 'DRAFT')->json('data.id'); // a revision never starts READY, even when READY is sent
        // The unfrozen revision is edited in place and marked READY again ...
        $this->putJson(self::BASE."/question-groups/{$rev}", array_merge($body, ['status' => 'READY']))->assertOk()->assertJsonPath('data.status', 'READY');
        // ... which only the new draft adopts.
        $sections = $this->readingSections($passage, []);
        $sections[0]['parts'][0]['items'] = [['question_group_id' => $rev]];
        $this->putVersion($set, ['sections' => $sections], 2)->assertOk();
        $this->publish($set, 2)->assertOk()->assertJsonPath('data.is_current', true)->assertJsonPath('data.sections.0.parts.0.items.0.number_end', 2);

        // Version 1: same status, hash, items and bank row, byte for byte.
        $v1Again = $v1->fresh();
        $this->assertSame('PUBLISHED', $v1Again->status->value);
        $this->assertSame($v1->content_hash, $v1Again->content_hash);
        $this->assertSame($v1Items, ExamItem::query()->whereHas('part.section', fn ($q) => $q->where('exam_version_id', $v1->id))->get()->map->getAttributes()->all());
        $this->assertSame('Original', $group->fresh()->title);
        $this->assertSame(3, $group->fresh()->questions()->count());
        $this->getJson(self::SETS."/{$set->public_id}/versions/1")->assertJsonPath('data.sections.0.parts.0.items.0.group.title', 'Original')->assertJsonPath('data.is_current', false);
        $this->assertSame(ExamVersion::where('version', 2)->value('id'), $set->fresh()->current_version_id);
    }

    public function test_one_passage_and_group_are_reused_by_two_exams_without_copying(): void
    {
        $passage = Passage::factory()->create();
        $shared = $this->readyGroup(['title' => 'Shared'], 3);
        $other = $this->readyGroup(['title' => 'Other'], 4);

        $first = $this->newSet(['title' => 'Part test']);
        $this->putVersion($first, ['sections' => $this->readingSections($passage, [$shared])])->assertOk();
        $second = $this->newSet(['title' => 'Skill test set', 'kind' => 'SKILL_TEST']);
        $this->putVersion($second, ['allowed_modes' => ['SKILL_TEST'], 'sections' => $this->readingSections($passage, [$other, $shared])])->assertOk();
        $this->publish($first)->assertOk();
        $this->publish($second)->assertOk();

        $this->assertSame(1, Passage::count());
        $this->assertSame(2, QuestionGroup::count());
        $this->assertSame(7, Question::count());
        $items = ExamItem::query()->where('question_group_id', $shared->id)->orderBy('id')->get();
        $this->assertCount(2, $items);
        // The same group carries different numbers in different exams.
        $this->assertSame([1, 3], [$items[0]->number_start, $items[0]->number_end]);
        $this->assertSame([5, 7], [$items[1]->number_start, $items[1]->number_end]);
        $this->getJson(self::BASE."/question-groups/{$shared->public_id}")->assertJsonCount(2, 'meta.usage');
    }

    public function test_a_full_mock_of_the_served_skills_publishes_and_previews_in_every_mode(): void
    {
        config(['exam.served_skills' => ['LISTENING', 'READING']]);
        $listening = $this->listeningPassage();
        $listeningGroup = $this->readyGroup(['skill' => 'LISTENING', 'title' => 'L1'], 4);
        $reading = Passage::factory()->create();
        $readingGroup = $this->readyGroup(['title' => 'R1'], 5);
        $writing = $this->postJson(self::BASE.'/question-groups', $this->groupBody(QuestionType::WRITING_TASK_2))->assertCreated()->json('data.id');
        $speaking = $this->postJson(self::BASE.'/question-groups', $this->groupBody(QuestionType::SPEAKING_PART_2))->assertCreated()->json('data.id');
        $lr = [
            ['skill' => 'LISTENING', 'title' => 'Listening', 'parts' => [['label' => 'Part 1', 'passage_id' => $listening->public_id, 'items' => [['question_group_id' => $listeningGroup->public_id]]]]],
            ['skill' => 'READING', 'title' => 'Reading', 'parts' => [['label' => 'Passage 1', 'passage_id' => $reading->public_id, 'items' => [['question_group_id' => $readingGroup->public_id]]]]],
        ];
        $set = $this->newSet(['title' => 'Full mock 1', 'kind' => 'FULL_MOCK', 'skill' => null, 'module' => 'BOTH']);

        // ADR-018: a full mock contains exactly the served skills; Writing and Speaking sections block FULL_MOCK.
        $this->putVersion($set, ['allowed_modes' => ['FULL_MOCK', 'SKILL_TEST', 'PART_TEST'], 'sections' => [...$lr,
            ['skill' => 'WRITING', 'title' => 'Writing', 'parts' => [['label' => 'Task 2', 'items' => [['question_group_id' => $writing]]]]],
            ['skill' => 'SPEAKING', 'title' => 'Speaking', 'parts' => [['label' => 'Part 2', 'items' => [['question_group_id' => $speaking]]]]],
        ]])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'Mode FULL_MOCK may only contain the served skills (LISTENING, READING); remove: WRITING, SPEAKING.');

        $this->putVersion($set, ['sections' => [$lr[0]]])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'Mode FULL_MOCK needs a section for every served skill; missing: READING.');

        $this->putVersion($set, ['sections' => $lr])->assertOk();
        $res = $this->publish($set)->assertOk();
        // numbering restarts per section
        $this->assertSame([1, 4], [$res->json('data.sections.0.parts.0.items.0.number_start'), $res->json('data.sections.0.parts.0.items.0.number_end')]);
        $this->assertSame([1, 5], [$res->json('data.sections.1.parts.0.items.0.number_start'), $res->json('data.sections.1.parts.0.items.0.number_end')]);

        foreach (['SKILL_TEST', 'PART_TEST', 'FULL_MOCK'] as $mode) {
            $p = $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview?mode=$mode")->assertOk()->assertJsonPath('data.mode', $mode)->assertJsonPath('data.is_preview', true);
            $this->assertCount(2, $p->json('data.sections'));
        }
    }

    public function test_first_published_at_is_set_at_the_first_publish_and_kept_on_republish(): void
    {
        $this->travelTo('2026-12-01 08:00:00');
        $set = $this->publishableSet();
        $this->assertNull($set->fresh()->first_published_at);
        $this->publish($set)->assertOk();
        $this->assertSame('2026-12-01 08:00:00', $set->fresh()->first_published_at->format('Y-m-d H:i:s'));

        $this->travelTo('2026-12-05 09:00:00');
        $this->postJson(self::SETS."/{$set->public_id}/versions")->assertCreated();
        $this->publish($set, 2)->assertOk();
        $fresh = $set->fresh();
        $this->assertSame(2, $fresh->currentVersion->version);
        $this->assertSame('2026-12-01 08:00:00', $fresh->first_published_at->format('Y-m-d H:i:s'));
        $this->getJson(self::SETS."/{$set->public_id}")->assertJsonPath('data.first_published_at', '2026-12-01T08:00:00+00:00')
            ->assertJsonPath('data.thumbnail_url', null);
    }

    // ---- publish validation (EX-06, QB-10) -------------------------------------------------------------------

    public function test_publish_is_blocked_for_an_empty_version_section_and_part(): void
    {
        $set = $this->newSet();
        $this->assertPublishBlocked($this->publish($set), 'no sections');

        $this->putVersion($set, ['sections' => [['skill' => 'READING', 'title' => 'Reading']]])->assertOk();
        $this->assertPublishBlocked($this->publish($set), "Section 1 'Reading' (READING) is empty");

        $this->putVersion($set, ['sections' => [['skill' => 'READING', 'title' => 'Reading', 'parts' => [['label' => 'Passage 1', 'passage_id' => Passage::factory()->create()->public_id]]]]])->assertOk();
        $this->assertPublishBlocked($this->publish($set), "Part 'Passage 1' of Section 1 'Reading' (READING) has no question groups");

        $this->assertSame('DRAFT', ExamVersion::first()->status->value);
        $this->assertSame(0, QuestionGroup::whereNotNull('frozen_at')->count());
    }

    public function test_publish_is_blocked_for_a_group_without_questions_missing_keys_and_numbering_gaps(): void
    {
        $passage = Passage::factory()->create();
        $set = $this->newSet();

        $empty = $this->readyGroup(['title' => 'No questions'], 0);
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$empty])])->assertOk();
        $this->assertPublishBlocked($this->publish($set), "Group 'No questions' (revision 1) in Part 'Passage 1' of Section 1 'Reading' (READING) has no questions");

        $keyless = $this->readyGroup(['title' => 'Keyless'], 3);
        QuestionAnswer::query()->where('question_id', $keyless->questions()->where('position', 2)->value('id'))->delete();
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$keyless])])->assertOk();
        $res = $this->publish($set);
        $this->assertPublishBlocked($res, 'Question 2: This question has no answer key');
        $this->assertSame(['sections.0.parts.0.items.0'], array_keys($res->json('errors')));

        $gap = $this->readyGroup(['title' => 'Gap'], 3);
        $gap->questions()->where('position', 2)->update(['position' => 5]);
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$gap])])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'gap in its question positions (1, 3, 5)');

        $this->assertSame(0, ExamItem::whereNotNull('number_start')->count());
    }

    public function test_publish_requires_original_content_confirmation_everywhere(): void
    {
        $set = $this->newSet();

        $this->putVersion($set, ['sections' => $this->readingSections(Passage::factory()->unconfirmed()->create(['title' => 'P']), [$this->readyGroup()])]);
        $this->assertPublishBlocked($this->publish($set), "Passage 'P' has no original-content confirmation (QB-10)");

        $this->putVersion($set, ['sections' => $this->readingSections(Passage::factory()->create(), [QuestionGroup::factory()->unconfirmed()->withQuestions(3)->create(['title' => 'G'])])]);
        $this->assertPublishBlocked($this->publish($set), "Group 'G' (revision 1)");
        $this->assertStringContainsString('original-content confirmation (QB-10)', $this->issueText($this->publish($set)));

        $image = $this->diagramAsset();
        $image->forceFill(['original_content_confirmed_at' => null, 'original_content_confirmed_by' => null])->save();
        $diagram = $this->readyGroup(['title' => 'Diagram', 'question_type' => 'DIAGRAM_LABEL_COMPLETION', 'payload' => ['schema_version' => 1, 'image_asset_id' => $image->public_id, 'max_words' => 2]]);
        $this->putVersion($set, ['sections' => $this->readingSections(Passage::factory()->create(), [$diagram])]);
        $this->assertPublishBlocked($this->publish($set), 'Image of Group');
    }

    public function test_publish_is_blocked_when_listening_audio_is_missing(): void
    {
        $set = $this->newSet(['title' => 'Listening test', 'skill' => 'LISTENING']);
        $group = $this->readyGroup(['skill' => 'LISTENING']);
        $section = fn (?Passage $p) => [['skill' => 'LISTENING', 'title' => 'Listening', 'parts' => [['label' => 'Part 1', 'passage_id' => $p?->public_id, 'items' => [['question_group_id' => $group->public_id]]]]]];

        // no passage at all
        $this->putVersion($set, ['sections' => $section(null)])->assertOk();
        $this->assertPublishBlocked($this->publish($set), "Part 'Part 1' of Section 1 'Listening' (LISTENING) has no audio");

        // passage without an audio asset (DRAFT status skips the READY completeness rule)
        $noAudio = Passage::factory()->create(['skill' => 'LISTENING', 'body' => null, 'status' => 'DRAFT']);
        $this->putVersion($set, ['sections' => $section($noAudio)])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'has no audio');

        // asset row exists but the file is gone from storage
        $lost = Passage::factory()->listening()->create();
        $this->putVersion($set, ['sections' => $section($lost)])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'is missing from storage');

        // file restored: now it publishes
        Storage::disk('local')->put($lost->audioAsset->path, $this->mp3());
        $this->publish($set)->assertOk();
    }

    public function test_publish_is_blocked_for_modes_that_are_not_allowed(): void
    {
        config(['exam.served_skills' => ['LISTENING', 'READING']]);
        $set = $this->publishableSet();
        $this->putVersion($set, ['allowed_modes' => ['FULL_MOCK']])->assertOk();
        $res = $this->publish($set);
        $this->assertPublishBlocked($res, 'Mode FULL_MOCK is not allowed: this set is limited to READING');
        $this->assertStringContainsString('missing: LISTENING.', $this->issueText($res)); // served skills (ADR-018)

        $this->putVersion($set, ['allowed_modes' => ['SKILL_TEST'], 'config' => ['PART_TEST' => ['audio' => ['replay' => true]]]])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'Configuration exists for PART_TEST, which is not an allowed mode');

        $this->putVersion($set, ['config' => ['SKILL_TEST' => ['timer' => ['scope' => 'part']]]])->assertOk();
        $this->publish($set)->assertOk();
    }

    public function test_a_paid_mode_with_a_zero_entitlement_cost_publishes_because_exams_no_longer_charge_credits(): void
    {
        $set = $this->publishableSet(); // ADR-018: access is a monthly plan quota, `entitlement.cost` has no effect

        $this->putVersion($set, ['config' => ['PART_TEST' => ['entitlement' => ['cost' => 0]]]])->assertOk();
        $this->publish($set)->assertOk();
    }

    public function test_publish_is_blocked_for_status_passage_module_skill_and_duplicates(): void
    {
        $passage = Passage::factory()->create();
        $set = $this->newSet();
        $put = fn (array $groups, ?Passage $p = null) => $this->putVersion($set, ['sections' => $this->readingSections($p ?? $passage, $groups)])->assertOk();

        $put([$this->readyGroup(['title' => 'Draft one', 'status' => 'DRAFT'])]);
        $this->assertPublishBlocked($this->publish($set), "Group 'Draft one' (revision 1) in Part 'Passage 1' of Section 1 'Reading' (READING) is DRAFT. Mark it READY");

        $put([$this->readyGroup(['title' => 'GT group', 'module' => 'GENERAL_TRAINING'])]);
        $this->assertPublishBlocked($this->publish($set), 'not compatible with the exam set module ACADEMIC');

        $other = Passage::factory()->create();
        $put([$this->readyGroup(['title' => 'Bound', 'passage_id' => $other->id])]);
        $this->assertPublishBlocked($this->publish($set), 'belongs to a different passage than the one bound to the part');

        $twice = $this->readyGroup(['title' => 'Twice']);
        $put([$twice, $twice]);
        $this->assertPublishBlocked($this->publish($set), "Group 'Twice' is used twice");

        $put([$this->readyGroup()], Passage::factory()->create(['status' => 'DRAFT', 'title' => 'Unfinished']));
        $this->assertPublishBlocked($this->publish($set), "Passage 'Unfinished' is DRAFT");

        $this->putVersion($set, ['sections' => [['skill' => 'READING', 'title' => 'R', 'parts' => [['label' => 'No passage', 'items' => [['question_group_id' => $this->readyGroup()->public_id]]]]]]])->assertOk();
        $this->assertPublishBlocked($this->publish($set), 'has no reading passage');
    }

    public function test_dry_run_validation_reports_issues_without_changing_anything(): void
    {
        $set = $this->newSet();
        $res = $this->getJson(self::SETS."/{$set->public_id}/versions/1/validate")->assertOk()->assertJsonPath('data.valid', false);
        $this->assertNotEmpty($res->json('data.issues.version'));

        $ok = $this->publishableSet();
        $this->getJson(self::SETS."/{$ok->public_id}/versions/1/validate")->assertOk()->assertJsonPath('data.valid', true);
        $this->assertSame('DRAFT', ExamVersion::where('exam_set_id', $ok->id)->first()->status->value);
        $this->assertSame(0, QuestionGroup::whereNotNull('frozen_at')->count());
    }

    // ---- archive and delete ----------------------------------------------------------------------------------

    public function test_archive_hides_from_student_scope_but_not_from_admin_and_restore_reverses_it(): void
    {
        $set = $this->publishableSet();
        $this->publish($set)->assertOk();
        $this->assertSame(1, ExamSet::visibleToStudents()->count());

        $this->postJson(self::SETS."/{$set->public_id}/archive")->assertOk()->assertJsonPath('data.status', 'ARCHIVED');
        $this->assertSame(0, ExamSet::visibleToStudents()->count());
        $this->getJson(self::SETS)->assertOk()->assertJsonPath('data.0.id', $set->public_id)->assertJsonPath('data.0.status', 'ARCHIVED');
        $this->getJson(self::SETS.'?status=ARCHIVED')->assertJsonCount(1, 'data');
        $this->getJson(self::SETS."/{$set->public_id}/versions/1")->assertOk()->assertJsonPath('data.status', 'PUBLISHED');
        $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview")->assertOk();
        $this->assertNotNull($this->audit('exam_set.archived', $set->id));

        $this->postJson(self::SETS."/{$set->public_id}/archive")->assertOk(); // idempotent
        $this->assertSame(1, AuditLog::where('action', 'exam_set.archived')->count());

        // cannot publish a new version of an archived set until it is restored
        $this->postJson(self::SETS."/{$set->public_id}/versions")->assertCreated();
        $this->publish($set, 2)->assertStatus(409)->assertJsonPath('reason', 'exam_set_archived');

        $this->postJson(self::SETS."/{$set->public_id}/restore")->assertOk()->assertJsonPath('data.status', 'PUBLISHED');
        $this->assertSame(1, ExamSet::visibleToStudents()->count());
    }

    public function test_archiving_the_current_version_moves_the_pointer_or_archives_the_set(): void
    {
        $set = $this->publishableSet();
        $this->publish($set)->assertOk();
        $this->postJson(self::SETS."/{$set->public_id}/versions")->assertCreated();
        $this->publish($set, 2)->assertOk();
        $this->assertSame(2, $set->fresh()->currentVersion->version);

        $this->postJson(self::SETS."/{$set->public_id}/versions/2/archive")->assertOk()->assertJsonPath('data.status', 'ARCHIVED')->assertJsonPath('data.immutable', true);
        $this->assertSame(1, $set->fresh()->currentVersion->version);
        $this->assertSame('PUBLISHED', $set->fresh()->status->value);

        $this->postJson(self::SETS."/{$set->public_id}/versions/1/archive")->assertOk();
        $this->assertNull($set->fresh()->current_version_id);
        $this->assertSame('ARCHIVED', $set->fresh()->status->value);
        $this->assertSame(0, ExamSet::visibleToStudents()->count());
        $this->assertSame(2, AuditLog::where('action', 'exam_version.archived')->count());

        $this->putVersion($set, ['notes' => 'x'], 2)->assertStatus(409);
    }

    public function test_draft_versions_and_never_published_sets_can_be_deleted(): void
    {
        $set = $this->publishableSet();
        $this->postJson(self::SETS."/{$set->public_id}/versions/1/archive")->assertStatus(409)->assertJsonPath('reason', 'version_not_published');
        $this->getJson(self::SETS."/{$set->public_id}/versions/9")->assertNotFound();

        $this->deleteJson(self::SETS."/{$set->public_id}/versions/1")->assertNoContent();
        $this->assertSame(0, ExamItem::count());
        $this->assertSame(3 + 0, Question::count()); // bank rows survive the draft

        $this->deleteJson(self::SETS."/{$set->public_id}")->assertNoContent();
        $this->assertModelMissing($set);
    }

    public function test_exam_set_list_filters(): void
    {
        $this->newSet(['title' => 'Alpha reading']);
        $this->newSet(['title' => 'Beta listening', 'skill' => 'LISTENING', 'module' => 'GENERAL_TRAINING', 'kind' => 'SKILL_TEST']);
        $this->newSet(['title' => 'Gamma full', 'kind' => 'FULL_MOCK', 'skill' => null, 'module' => 'BOTH']);

        $titles = fn (string $qs) => collect($this->getJson(self::SETS.$qs)->assertOk()->json('data'))->pluck('title')->sort()->values()->all();
        $this->assertCount(3, $titles(''));
        $this->assertSame(['Beta listening'], $titles('?skill=LISTENING'));
        $this->assertSame(['Gamma full'], $titles('?kind=FULL_MOCK'));
        $this->assertSame(['Beta listening'], $titles('?module=GENERAL_TRAINING'));
        $this->assertSame(['Alpha reading'], $titles('?q=alpha'));
        $this->assertSame([], $titles('?status=PUBLISHED'));
        $this->getJson(self::SETS.'?kind=NOPE')->assertStatus(422);
    }

    public function test_media_assets_are_not_touched_by_publish(): void
    {
        $listening = $this->listeningPassage();
        $asset = $listening->audioAsset;
        $group = $this->readyGroup(['skill' => 'LISTENING']);
        $set = $this->newSet(['title' => 'Listening set', 'skill' => 'LISTENING']);
        $this->putVersion($set, ['sections' => [['skill' => 'LISTENING', 'title' => 'Listening', 'parts' => [['label' => 'Part 1', 'passage_id' => $listening->public_id, 'items' => [['question_group_id' => $group->public_id]]]]]]])->assertOk();
        $this->publish($set)->assertOk();
        $this->assertSame($asset->getAttributes(), MediaAsset::find($asset->id)->getAttributes());
    }
}
