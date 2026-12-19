<?php

namespace Tests\Feature\QuestionBank;

use App\Enums\QuestionType;
use App\Http\Resources\Api\V1\Exam\StudentQuestionGroupResource;
use App\Models\AuditLog;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionGroup;
use Illuminate\Http\Request;
use PHPUnit\Framework\Attributes\DataProvider;

class QuestionBankApiTest extends QuestionBankTestCase
{
    private const GROUPS = self::BASE.'/question-groups';

    private const PASSAGES = self::BASE.'/passages';

    /** @return array<string, array{QuestionType}> */
    public static function allTypes(): array
    {
        $out = [];
        foreach (QuestionType::cases() as $type) {
            $out[$type->value] = [$type];
        }

        return $out;
    }

    #[DataProvider('allTypes')]
    public function test_every_question_type_can_be_created_and_keys_stay_out_of_payloads(QuestionType $type): void
    {
        $image = $this->diagramAsset();
        $res = $this->postJson(self::GROUPS, $this->groupBody($type, $image->public_id))->assertCreated();

        $group = QuestionGroup::query()->where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertSame($type, $group->question_type);
        $this->assertSame(1, $group->revision);
        $this->assertSame($group->public_id, $group->lineage_id);
        $this->assertSame($type->scoringMode(), $group->scoring_mode);
        $this->assertSame(1, $group->payload['schema_version']);

        // No key material anywhere in the client-visible JSON columns.
        $json = json_encode([$group->payload, $group->questions->map->payload->all()]);
        $this->assertDoesNotMatchRegularExpression('/"(answers?|correct|is_primary|normalized|solution)"/i', $json);

        $expectKeys = $type->isNumbered();
        $this->assertSame($expectKeys, QuestionAnswer::query()->whereIn('question_id', $group->questions->pluck('id'))->exists());
        $this->assertSame(count($this->groupBody($type, $image->public_id)['questions']), $group->questions->count());
        $this->assertSame(['position' => 1], ['position' => $group->questions->first()->position]);
    }

    public function test_answer_keys_in_payloads_are_rejected_for_every_family(): void
    {
        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $body['questions'][0]['payload']['answer'] = 'nine';
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.answer');

        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $body['payload']['answers'] = ['nine'];
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('payload.answers');

        $body = $this->groupBody(QuestionType::MULTIPLE_CHOICE_SINGLE);
        $body['questions'][0]['payload']['options'][1]['correct'] = true;
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.options.1.correct');

        $body = $this->groupBody(QuestionType::WRITING_TASK_2);
        $body['payload']['sample_answer'] = 'x';
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('payload.sample_answer');

        $this->assertSame(0, QuestionGroup::count());
    }

    public function test_ready_requires_complete_keys_but_a_draft_may_be_incomplete(): void
    {
        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $body['questions'][1]['answers'] = [];

        $res = $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('questions.1.answers');
        $this->assertStringContainsString('no answer key', $res->json('errors')['questions.1.answers'][0]);
    }

    public function test_draft_status_is_honoured(): void
    {
        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['status' => 'DRAFT']);
        $body['questions'][1]['answers'] = [];
        $this->postJson(self::GROUPS, $body)->assertCreated()->assertJsonPath('data.status', 'DRAFT');
    }

    public function test_completion_answers_are_normalized_deduplicated_and_word_limited(): void
    {
        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $body['questions'][0]['answers'] = [['value' => '  Nine O\'Clock. '], ['value' => '9   AM', 'is_primary' => true]];
        $res = $this->postJson(self::GROUPS, $body)->assertCreated();

        $answers = Question::query()->where('public_id', $res->json('data.questions.0.id'))->firstOrFail()->answers;
        $this->assertSame(["nine o'clock", '9 am'], $answers->pluck('normalized')->all());
        $this->assertSame([false, true], $answers->pluck('is_primary')->all());

        $dup = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $dup['questions'][0]['answers'] = [['value' => 'Nine'], ['value' => ' nine. ']];
        $this->postJson(self::GROUPS, $dup)->assertStatus(422)->assertJsonValidationErrors('questions.0.answers');

        $long = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $long['questions'][0]['answers'] = [['value' => 'nine in the morning']];
        $this->postJson(self::GROUPS, $long)->assertStatus(422)->assertJsonValidationErrors('questions.0.answers');
    }

    public function test_option_based_families_validate_labels_and_counts(): void
    {
        $mcq = $this->groupBody(QuestionType::MULTIPLE_CHOICE_SINGLE);
        $mcq['questions'][0]['answers'] = [['value' => 'Z']];
        $this->postJson(self::GROUPS, $mcq)->assertStatus(422)->assertJsonValidationErrors('questions.0.answers');

        $multi = $this->groupBody(QuestionType::MULTIPLE_CHOICE_MULTI);
        $multi['questions'] = [$multi['questions'][0]]; // choose TWO but one question
        $this->postJson(self::GROUPS, $multi)->assertStatus(422)->assertJsonValidationErrors('questions');

        $multi = $this->groupBody(QuestionType::MULTIPLE_CHOICE_MULTI);
        $multi['questions'][1]['answers'] = [['value' => 'A']]; // same option twice
        $this->postJson(self::GROUPS, $multi)->assertStatus(422)->assertJsonValidationErrors('questions.1.answers');

        $match = $this->groupBody(QuestionType::MATCHING_HEADINGS);
        $match['questions'][1]['answers'] = [['value' => 'ii']]; // options_reusable is false
        $this->postJson(self::GROUPS, $match)->assertStatus(422)->assertJsonValidationErrors('questions.1.answers');

        $tri = $this->groupBody(QuestionType::TRUE_FALSE_NOT_GIVEN);
        $tri['questions'][0]['answers'] = [['value' => 'YES']];
        $this->postJson(self::GROUPS, $tri)->assertStatus(422)->assertJsonValidationErrors('questions.0.answers');

        $dup = $this->groupBody(QuestionType::MULTIPLE_CHOICE_SINGLE);
        $dup['questions'][0]['payload']['options'][1]['label'] = 'a'; // duplicate label, case-insensitive
        $this->postJson(self::GROUPS, $dup)->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.options.1.label');
    }

    public function test_template_placeholders_must_match_questions_and_diagram_needs_an_image(): void
    {
        $body = $this->groupBody(QuestionType::SUMMARY_COMPLETION);
        $body['payload']['template'] = 'Only [[1]] and [[3]].';
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('payload.template');

        $body = $this->groupBody(QuestionType::SUMMARY_COMPLETION);
        $body['payload']['template'] = 'Only [[1]] here.';
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('payload.template');

        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::DIAGRAM_LABEL_COMPLETION, null))
            ->assertStatus(422)->assertJsonValidationErrors('payload.image_asset_id');
        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::DIAGRAM_LABEL_COMPLETION, str_repeat('A', 26)))
            ->assertStatus(422)->assertJsonValidationErrors('payload.image_asset_id');

        $audio = MediaAsset::factory()->create();
        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::DIAGRAM_LABEL_COMPLETION, $audio->public_id))
            ->assertStatus(422)->assertJsonValidationErrors('payload.image_asset_id');
    }

    public function test_skill_and_passage_consistency(): void
    {
        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::TRUE_FALSE_NOT_GIVEN, null, ['skill' => 'LISTENING']))
            ->assertStatus(422)->assertJsonValidationErrors('skill');

        $listening = $this->listeningPassage();
        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['passage_id' => $listening->public_id]))
            ->assertStatus(422)->assertJsonValidationErrors('passage_id');

        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::WRITING_TASK_2, null, ['passage_id' => Passage::factory()->create()->public_id]))
            ->assertStatus(422)->assertJsonValidationErrors('passage_id');

        $academic = Passage::factory()->create(['module' => 'ACADEMIC']);
        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['passage_id' => $academic->public_id, 'module' => 'GENERAL_TRAINING']))
            ->assertStatus(422)->assertJsonValidationErrors('passage_id');

        $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['passage_id' => $academic->public_id, 'module' => 'ACADEMIC']))
            ->assertCreated()->assertJsonPath('data.passage_id', $academic->public_id);
    }

    public function test_unfrozen_group_is_edited_in_place(): void
    {
        $id = $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION))->assertCreated()->json('data.id');

        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['title' => 'Renamed']);
        $body['questions'] = [$body['questions'][0]];
        $res = $this->putJson(self::GROUPS."/$id", $body)->assertOk()->assertJsonPath('meta.revised', false);

        $this->assertSame($id, $res->json('data.id'));
        $this->assertSame(1, QuestionGroup::count());
        $this->assertSame('Renamed', QuestionGroup::first()->title);
        $this->assertSame(1, QuestionGroup::first()->questions()->count());

        $this->putJson(self::GROUPS."/$id", $this->groupBody(QuestionType::TRUE_FALSE_NOT_GIVEN))->assertStatus(422)->assertJsonValidationErrors('question_type');
    }

    public function test_editing_a_frozen_group_creates_a_new_revision_and_leaves_the_old_row_untouched(): void
    {
        $old = $this->readyGroup(['title' => 'Frozen original', 'frozen_at' => now()->subDay()], 3);
        $snapshot = [
            'attrs' => $old->fresh()->getAttributes(),
            'questions' => $old->questions()->with('answers')->get()->toArray(),
        ];

        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['title' => 'Revised', 'status' => 'DRAFT']);
        $res = $this->putJson(self::GROUPS."/{$old->public_id}", $body)->assertCreated()
            ->assertJsonPath('meta.revised', true)->assertJsonPath('meta.revised_from', $old->public_id)
            ->assertJsonPath('data.revision', 2)->assertJsonPath('data.lineage_id', $old->lineage_id)
            ->assertJsonPath('data.is_frozen', false)->assertJsonPath('data.status', 'DRAFT');
        $this->assertNotSame($old->public_id, $res->json('data.id'));

        $after = $old->fresh();
        $this->assertSame($snapshot['attrs'], $after->getAttributes());
        $this->assertSame($snapshot['questions'], $after->questions()->with('answers')->get()->toArray());
        $this->assertSame(2, QuestionGroup::query()->where('lineage_id', $old->lineage_id)->count());

        // The new revision is the one to edit now; editing the stale frozen one again is refused.
        $this->putJson(self::GROUPS."/{$old->public_id}", $body)->assertStatus(409)
            ->assertJsonPath('reason', 'newer_revision_exists')->assertJsonPath('data.latest_revision_id', $res->json('data.id'));
        $this->putJson(self::GROUPS.'/'.$res->json('data.id'), $body)->assertOk()->assertJsonPath('meta.revised', false);

        $this->assertNotNull(AuditLog::where('action', 'question_group.revised')->first());
    }

    public function test_origin_confirmation_is_recorded_and_not_carried_to_a_revision(): void
    {
        $res = $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION))->assertCreated();
        $group = QuestionGroup::where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertSame($this->admin->id, $group->original_content_confirmed_by);
        $this->assertNotNull($group->original_content_confirmed_at);
        $this->assertSame('Authored by the content team', $group->source);

        $unconfirmed = $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['confirm_original' => false]))->assertCreated();
        $this->assertNull(QuestionGroup::where('public_id', $unconfirmed->json('data.id'))->first()->original_content_confirmed_at);

        $group->forceFill(['frozen_at' => now()])->save();
        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION, null, ['status' => 'DRAFT']);
        unset($body['confirm_original']);
        $new = $this->putJson(self::GROUPS."/{$group->public_id}", $body)->assertCreated();
        $this->assertNull(QuestionGroup::where('public_id', $new->json('data.id'))->first()->original_content_confirmed_at);
    }

    public function test_delete_rules_and_conflicts(): void
    {
        $free = $this->readyGroup();
        $this->deleteJson(self::GROUPS."/{$free->public_id}")->assertNoContent();
        $this->assertModelMissing($free);
        $this->assertSame(0, Question::count());

        $frozen = $this->readyGroup(['frozen_at' => now()]);
        $this->deleteJson(self::GROUPS."/{$frozen->public_id}")->assertStatus(409)->assertJsonPath('reason', 'bank_item_frozen')->assertJsonPath('code', 'conflict');

        $used = $this->readyGroup();
        $set = $this->newSet();
        $this->putVersion($set, ['sections' => $this->readingSections(Passage::factory()->create(), [$used])])->assertOk();
        $this->deleteJson(self::GROUPS."/{$used->public_id}")->assertStatus(409)->assertJsonPath('reason', 'bank_item_in_use');
        $this->getJson(self::GROUPS."/{$used->public_id}")->assertOk()->assertJsonPath('meta.usage.0.title', $set->title)->assertJsonPath('meta.usage.0.status', 'DRAFT');
    }

    public function test_list_filters_search_pagination_and_latest_only(): void
    {
        $this->readyGroup(['title' => 'Alpha tea', 'module' => 'ACADEMIC']);
        $this->readyGroup(['title' => 'Beta coffee', 'module' => 'GENERAL_TRAINING', 'status' => 'DRAFT']);
        $listening = $this->readyGroup(['title' => 'Gamma', 'skill' => 'LISTENING', 'question_type' => 'SHORT_ANSWER']);
        $old = $this->readyGroup(['title' => 'Old rev', 'frozen_at' => now()]);
        QuestionGroup::factory()->create(['lineage_id' => $old->lineage_id, 'revision' => 2, 'title' => 'New rev']);

        $titles = fn (string $qs) => collect($this->getJson(self::GROUPS.$qs)->assertOk()->json('data'))->pluck('title')->sort()->values()->all();
        $this->assertSame(['Alpha tea', 'Beta coffee', 'Gamma', 'New rev', 'Old rev'], $titles(''));
        $this->assertSame(['Gamma'], $titles('?skill=LISTENING'));
        $this->assertSame(['Gamma'], $titles('?question_type=SHORT_ANSWER'));
        $this->assertSame(['Beta coffee'], $titles('?module=GENERAL_TRAINING'));
        $this->assertSame(['Beta coffee'], $titles('?status=DRAFT'));
        $this->assertSame(['Alpha tea'], $titles('?q=tea'));
        $this->assertSame(['Alpha tea', 'Beta coffee', 'Gamma', 'New rev'], $titles('?latest_only=1'));

        $page = $this->getJson(self::GROUPS.'?per_page=2&page=2')->assertOk();
        $this->assertSame(2, $page->json('meta.per_page'));
        $this->assertSame(5, $page->json('meta.total'));
        $this->assertCount(2, $page->json('data'));
        $this->getJson(self::GROUPS.'?skill=NOPE')->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->assertSame($listening->public_id, $this->getJson(self::GROUPS.'?skill=LISTENING')->json('data.0.id'));
    }

    public function test_archive_and_restore_keep_frozen_rows_readable(): void
    {
        $group = $this->readyGroup(['frozen_at' => now()]);
        $this->postJson(self::GROUPS."/{$group->public_id}/archive")->assertOk()->assertJsonPath('data.status', 'ARCHIVED');
        $this->assertNotNull($group->fresh()->frozen_at);
        $this->getJson(self::GROUPS."/{$group->public_id}")->assertOk();
        $this->postJson(self::GROUPS."/{$group->public_id}/restore")->assertOk()->assertJsonPath('data.status', 'READY');
        $this->assertNotNull(AuditLog::where('action', 'question_group.archived')->first());

        $passage = Passage::factory()->create();
        $this->postJson(self::PASSAGES."/{$passage->public_id}/archive")->assertOk()->assertJsonPath('data.status', 'ARCHIVED');
        $this->postJson(self::PASSAGES."/{$passage->public_id}/restore")->assertOk()->assertJsonPath('data.status', 'DRAFT');
    }

    // ---- passages ------------------------------------------------------------------------------------------

    public function test_reading_passage_body_is_sanitized_and_origin_is_recorded(): void
    {
        $res = $this->postJson(self::PASSAGES, [
            'skill' => 'READING', 'module' => 'ACADEMIC', 'title' => '<b>Tea</b> history', 'status' => 'READY',
            'body' => '<p onclick="steal()">Hello <strong style="x">world</strong></p><script>alert(1)</script><a href="javascript:x">link</a>',
            'source' => 'Written by the team', 'confirm_original' => true,
        ])->assertCreated();

        $body = $res->json('data.body');
        $this->assertStringNotContainsString('<script', $body);
        $this->assertStringNotContainsString('onclick', $body);
        $this->assertStringNotContainsString('<a ', $body);
        $this->assertStringContainsString('<p>Hello <strong>world</strong></p>', $body);
        $this->assertSame('Tea history', $res->json('data.title'));
        $this->assertNotNull($res->json('data.original_content_confirmed_at'));
        $this->assertSame(1, $res->json('data.revision'));
    }

    public function test_passage_validation_rules(): void
    {
        $this->postJson(self::PASSAGES, ['skill' => 'READING', 'module' => 'BOTH', 'title' => 'T', 'status' => 'READY'])
            ->assertStatus(422)->assertJsonValidationErrors('body');
        $this->postJson(self::PASSAGES, ['skill' => 'LISTENING', 'module' => 'BOTH', 'title' => 'T', 'status' => 'READY'])
            ->assertStatus(422)->assertJsonValidationErrors('audio_asset_id');
        $this->postJson(self::PASSAGES, ['skill' => 'WRITING', 'module' => 'BOTH', 'title' => 'T'])->assertStatus(422)->assertJsonValidationErrors('skill');

        $image = $this->diagramAsset();
        $this->postJson(self::PASSAGES, ['skill' => 'LISTENING', 'module' => 'BOTH', 'title' => 'T', 'audio_asset_id' => $image->public_id])
            ->assertStatus(422)->assertJsonValidationErrors('audio_asset_id');

        $audio = MediaAsset::factory()->create();
        $this->postJson(self::PASSAGES, ['skill' => 'READING', 'module' => 'BOTH', 'title' => 'T', 'audio_asset_id' => $audio->public_id])
            ->assertStatus(422)->assertJsonValidationErrors('audio_asset_id');
        $this->postJson(self::PASSAGES, ['skill' => 'LISTENING', 'module' => 'BOTH', 'title' => 'T', 'status' => 'READY', 'audio_asset_id' => $audio->public_id])
            ->assertCreated()->assertJsonPath('data.audio.id', $audio->public_id);
    }

    public function test_frozen_passage_edit_creates_a_revision_and_delete_rules(): void
    {
        $passage = Passage::factory()->create(['title' => 'Frozen text', 'frozen_at' => now()]);
        $before = $passage->fresh()->getAttributes();

        $res = $this->patchJson(self::PASSAGES."/{$passage->public_id}", ['title' => 'Edited'])->assertCreated()
            ->assertJsonPath('data.revision', 2)->assertJsonPath('data.title', 'Edited')->assertJsonPath('data.is_frozen', false)
            ->assertJsonPath('data.status', 'DRAFT')
            ->assertJsonPath('meta.revised_from', $passage->public_id);
        $this->assertSame('<p>Original sample text written for tests.</p>', $res->json('data.body')); // partial update keeps the rest
        $this->assertSame($before, $passage->fresh()->getAttributes());
        $this->assertNull($res->json('data.original_content_confirmed_at'));

        $this->deleteJson(self::PASSAGES."/{$passage->public_id}")->assertStatus(409)->assertJsonPath('reason', 'bank_item_frozen');

        $used = Passage::factory()->create();
        $this->readyGroup(['passage_id' => $used->id]);
        $this->deleteJson(self::PASSAGES."/{$used->public_id}")->assertStatus(409)->assertJsonPath('reason', 'bank_item_in_use');

        $free = Passage::factory()->create();
        $this->deleteJson(self::PASSAGES."/{$free->public_id}")->assertNoContent();
    }

    // ---- Completion template markup and diagram gap coordinates (Listening player) ---------------------------

    /** Create body for a 2-question summary completion whose group template is $template. */
    private function templateBody(string $template, array $over = []): array
    {
        $body = $this->groupBody(QuestionType::SUMMARY_COMPLETION, null, $over);
        $body['payload']['template'] = $template;

        return $body;
    }

    /** The student-facing group JSON exactly as the exam player receives it. */
    private function studentGroup(string $publicId): array
    {
        $group = QuestionGroup::query()->where('public_id', $publicId)->with('questions')->firstOrFail();

        return (new StudentQuestionGroupResource($group))->resolve(Request::create('/'));
    }

    public function test_template_markup_is_stored_sanitised_and_reaches_the_student_unchanged(): void
    {
        $html = '<h3>Booking form</h3><table><thead><tr><th colspan="2">Details</th></tr></thead><tbody><tr><td>Name</td><td>[[1]]</td></tr>'
            .'<tr><td rowspan="2">Notes</td><td>[[2]]</td></tr></tbody></table>'
            .'<ul><li><strong>Tip</strong> and <em>tip</em></li></ul><dl><dt>Label</dt><dd>text</dd></dl><p>a<br>b<sup>2</sup><sub>i</sub><u>u</u></p>';

        $res = $this->postJson(self::GROUPS, $this->templateBody($html))->assertCreated();
        $this->assertSame($html, $res->json('data.payload.template'));
        $this->assertSame($html, QuestionGroup::query()->where('public_id', $res->json('data.id'))->firstOrFail()->payload['template']);
        $this->assertSame($html, $this->studentGroup($res->json('data.id'))['payload']['template']);
    }

    /** @return array<string, array{string, string}> input => expected stored template (markers 1 and 2 always present) */
    public static function hostileTemplates(): array
    {
        return [
            'attribute smuggling on cells and table' => [
                '<table style="width:1px" class="a" id="b"><tbody><tr><td colspan="2" onclick="x()" style="y">[[1]]</td><th rowspan=\'3\' href="javascript:x">[[2]]</th></tr></tbody></table>',
                '<table><tbody><tr><td colspan="2">[[1]]</td><th rowspan="3">[[2]]</th></tr></tbody></table>',
            ],
            'non numeric or out of range spans are dropped' => [
                '<table><tr><td colspan="2 onclick=x" rowspan="-1">[[1]]</td><td colspan="100" rowspan="0">[[2]]</td></tr></table>',
                '<table><tr><td>[[1]]</td><td>[[2]]</td></tr></table>',
            ],
            'colspan on other tags is dropped' => [
                '<p colspan="2">[[1]]</p><ul><li rowspan="2">[[2]]</li></ul>',
                '<p>[[1]]</p><ul><li>[[2]]</li></ul>',
            ],
            'uppercase tags and handlers' => [
                '<P ONCLICK=x>[[1]]<STRONG STYLE=x>b</STRONG></P><SCRIPT>alert(1)</SCRIPT><UL><LI CLASS=a>[[2]]</LI></UL>',
                '<p>[[1]]<strong>b</strong></p><ul><li>[[2]]</li></ul>',
            ],
            'nested script' => [
                '<ul><li>[[1]]<script>alert(1)</script></li><li><b><script><script>x</script></script>[[2]]</b></li></ul>',
                '<ul><li>[[1]]</li><li><b>[[2]]</b></li></ul>',
            ],
            'link image iframe style' => [
                '<p>[[1]] <a href="javascript:x" class="c">link</a><img src=x onerror=1><iframe src="//e">fb</iframe><style>p{}</style> [[2]]</p>',
                '<p>[[1]] link [[2]]</p>',
            ],
            'definition list attributes' => [
                '<dl><dt class="x">Name</dt><dd id="y">[[1]]</dd><dt>Tel</dt><dd onclick=z>[[2]]</dd></dl>',
                '<dl><dt>Name</dt><dd>[[1]]</dd><dt>Tel</dt><dd>[[2]]</dd></dl>',
            ],
            'entities stay text' => [
                '<p>[[1]] &lt;script&gt;alert(1)&lt;/script&gt; &amp; [[2]]</p>',
                '<p>[[1]] &lt;script&gt;alert(1)&lt;/script&gt; &amp; [[2]]</p>',
            ],
        ];
    }

    #[DataProvider('hostileTemplates')]
    public function test_template_markup_outside_the_allow_list_is_removed(string $input, string $expected): void
    {
        $res = $this->postJson(self::GROUPS, $this->templateBody($input))->assertCreated();

        $template = (string) $res->json('data.payload.template');
        $this->assertSame($expected, $template);
        $this->assertSame($expected, $this->studentGroup($res->json('data.id'))['payload']['template']);
        foreach (['<script', '<iframe', '<style', '<img', '<a ', 'onclick', 'onerror', 'javascript:', 'class=', 'style=', 'href=', 'id='] as $needle) {
            $this->assertStringNotContainsStringIgnoringCase($needle, $template);
        }
    }

    public function test_plain_text_template_behaves_as_before(): void
    {
        $text = 'Tea (cost > 5 & more) is grown in [[1]] and drunk in [[2]].';
        $res = $this->postJson(self::GROUPS, $this->templateBody("  $text  "))->assertCreated();
        $this->assertSame($text, $res->json('data.payload.template'));

        $this->postJson(self::GROUPS, $this->templateBody('<p>no gaps here</p>'))->assertStatus(422)->assertJsonValidationErrors('payload.template');
    }

    public function test_template_markers_inside_cells_and_list_items_are_validated_and_counted(): void
    {
        $dup = '<table><tr><td>[[1]]</td><td>[[1]]</td></tr></table><ul><li>[[2]]</li></ul>';
        $res = $this->postJson(self::GROUPS, $this->templateBody($dup))->assertStatus(422)->assertJsonValidationErrors('payload.template');
        $this->assertStringContainsString('only once', $res->json('errors')['payload.template'][0]);

        $missing = '<table><tr><td>[[1]]</td></tr></table><ul><li>no second gap</li></ul>';
        $res = $this->postJson(self::GROUPS, $this->templateBody($missing))->assertStatus(422)->assertJsonValidationErrors('payload.template');
        $this->assertStringContainsString('Question 2 has no [[2]]', $res->json('errors')['payload.template'][0]);

        $unknown = '<table><tr><td>[[1]]</td><td>[[2]]</td><td>[[3]]</td></tr></table>';
        $this->postJson(self::GROUPS, $this->templateBody($unknown))->assertStatus(422)->assertJsonValidationErrors('payload.template');

        // A marker split by a tag is not a marker, so the question still lacks its placeholder.
        $this->postJson(self::GROUPS, $this->templateBody('<p>[[<b>1</b>]] [[2]]</p>'))->assertStatus(422)->assertJsonValidationErrors('payload.template');
    }

    public function test_template_length_is_capped(): void
    {
        $this->postJson(self::GROUPS, $this->templateBody('[[1]] [[2]] '.str_repeat('a', 20000)))->assertStatus(422)->assertJsonValidationErrors('payload.template');
        $this->postJson(self::GROUPS, $this->templateBody('<p>[[1]] [[2]]</p>'.str_repeat('<b></b>', 20000)))->assertStatus(422)->assertJsonValidationErrors('payload.template');
        $this->postJson(self::GROUPS, $this->templateBody('[[1]] [[2]] '.str_repeat('a', 19000)))->assertCreated();
    }

    public function test_matching_column_headings_are_optional_plain_text_and_exposed_to_the_student(): void
    {
        $body = $this->groupBody(QuestionType::MATCHING);
        $absent = $this->postJson(self::GROUPS, $body)->assertCreated();
        $this->assertArrayNotHasKey('items_heading', $absent->json('data.payload'));
        $this->assertArrayNotHasKey('options_heading', $absent->json('data.payload'));

        $body['payload'] += ['items_heading' => '  <b>People</b> ', 'options_heading' => 'Staff Responsibilities'];
        $res = $this->postJson(self::GROUPS, $body)->assertCreated()
            ->assertJsonPath('data.payload.items_heading', 'People')
            ->assertJsonPath('data.payload.options_heading', 'Staff Responsibilities');

        $student = $this->studentGroup($res->json('data.id'));
        $this->assertSame('People', $student['payload']['items_heading']);
        $this->assertSame('Staff Responsibilities', $student['payload']['options_heading']);
        $json = json_encode($student);
        $this->assertDoesNotMatchRegularExpression('/"(answers?|correct|is_primary|normalized|solution)"/i', $json);

        // Blank headings are dropped, not stored as empty strings.
        $blank = $this->groupBody(QuestionType::MATCHING);
        $blank['payload'] += ['items_heading' => ' <i></i> ', 'options_heading' => null];
        $res = $this->postJson(self::GROUPS, $blank)->assertCreated();
        $this->assertSame($absent->json('data.payload'), $res->json('data.payload'));
    }

    public function test_matching_display_hint_is_validated_stored_and_exposed_to_the_student(): void
    {
        $body = $this->groupBody(QuestionType::MATCHING);
        $this->assertArrayNotHasKey('display', $this->postJson(self::GROUPS, $body)->assertCreated()->json('data.payload'));

        $body['payload']['display'] = 'TABLE';
        $res = $this->postJson(self::GROUPS, $body)->assertCreated()->assertJsonPath('data.payload.display', 'TABLE');
        $this->assertSame('TABLE', $this->studentGroup($res->json('data.id'))['payload']['display']);

        $body['payload']['display'] = 'GRID';
        $this->postJson(self::GROUPS, $body)->assertStatus(422)->assertJsonValidationErrors('payload.display');

        $other = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $other['payload']['display'] = 'TABLE';
        $this->postJson(self::GROUPS, $other)->assertStatus(422)->assertJsonValidationErrors('payload.display');
    }

    public function test_matching_column_headings_are_limited_and_belong_to_matching_only(): void
    {
        $long = $this->groupBody(QuestionType::MATCHING);
        $long['payload']['options_heading'] = str_repeat('a', 61);
        $this->postJson(self::GROUPS, $long)->assertStatus(422)->assertJsonValidationErrors('payload.options_heading');

        $notText = $this->groupBody(QuestionType::MATCHING);
        $notText['payload']['items_heading'] = ['x'];
        $this->postJson(self::GROUPS, $notText)->assertStatus(422)->assertJsonValidationErrors('payload.items_heading');

        $other = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        $other['payload']['items_heading'] = 'People';
        $this->postJson(self::GROUPS, $other)->assertStatus(422)->assertJsonValidationErrors('payload.items_heading');
    }

    /** @return array<string, array{QuestionType}> */
    public static function diagramTypes(): array
    {
        return [
            'diagram' => [QuestionType::DIAGRAM_LABEL_COMPLETION],
            'plan map' => [QuestionType::PLAN_MAP_DIAGRAM_LABELLING],
        ];
    }

    #[DataProvider('diagramTypes')]
    public function test_diagram_gap_coordinates_are_accepted_and_exposed_to_the_student_without_keys(QuestionType $type): void
    {
        $image = $this->diagramAsset();
        $body = $this->groupBody($type, $image->public_id);
        $body['questions'][0]['payload'] += ['x' => 12.5, 'y' => 0];
        $body['questions'][1]['payload'] += ['x' => 100, 'y' => 33];

        $res = $this->postJson(self::GROUPS, $body)->assertCreated()
            ->assertJsonPath('data.questions.0.payload.x', 12.5)->assertJsonPath('data.questions.0.payload.y', 0)
            ->assertJsonPath('data.questions.1.payload.x', 100)->assertJsonPath('data.questions.1.payload.y', 33);

        $student = $this->studentGroup($res->json('data.id'));
        $this->assertEquals(12.5, $student['questions'][0]['payload']['x']);
        $this->assertEquals(0, $student['questions'][0]['payload']['y']);
        $this->assertEquals(100, $student['questions'][1]['payload']['x']);
        $this->assertEquals(33, $student['questions'][1]['payload']['y']);
        $json = json_encode($student);
        $this->assertDoesNotMatchRegularExpression('/"(answers?|correct|is_primary|normalized|solution)"/i', $json);
        foreach (['front desk', 'cafe'] as $key) {
            $this->assertStringNotContainsString($key, $json);
        }

        // Coordinates are optional: a group without them still saves.
        $this->postJson(self::GROUPS, $this->groupBody($type, $image->public_id))->assertCreated()->assertJsonMissingPath('data.questions.0.payload.x');
    }

    public function test_diagram_gap_coordinates_must_come_in_pairs_within_0_to_100(): void
    {
        $image = $this->diagramAsset();
        $with = function (array $extra) use ($image) {
            $body = $this->groupBody(QuestionType::PLAN_MAP_DIAGRAM_LABELLING, $image->public_id);
            $body['questions'][0]['payload'] += $extra;

            return $body;
        };

        $this->postJson(self::GROUPS, $with(['x' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.y');
        $this->postJson(self::GROUPS, $with(['y' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.x');
        $this->postJson(self::GROUPS, $with(['x' => 10, 'y' => 101]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.y');
        $this->postJson(self::GROUPS, $with(['x' => -1, 'y' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.x');
        $this->postJson(self::GROUPS, $with(['x' => 100.01, 'y' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.x');
        $this->postJson(self::GROUPS, $with(['x' => 'abc', 'y' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.x');
        $this->postJson(self::GROUPS, $with(['x' => '50', 'y' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.x');
        $this->postJson(self::GROUPS, $with(['x' => [1], 'y' => 10]))->assertStatus(422)->assertJsonValidationErrors('questions.0.payload.x');
        $this->assertSame(0, QuestionGroup::count());
    }
}
