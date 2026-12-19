<?php

namespace Tests\Feature\QuestionBank;

use App\Models\AuditLog;
use App\Models\ExamSet;
use App\Models\Passage;
use App\Models\QuestionGroup;

/** Reading/Listening fast import: convert (pure), commit, dry run, duplicates, mapping per type. */
class ExamImportTest extends QuestionBankTestCase
{
    private const SAMPLES = __DIR__.'/../../../../docs/samples/exam-import/';

    private function sample(string $file): array
    {
        $raw = json_decode((string) file_get_contents(self::SAMPLES.$file), true);

        return $raw['tests'] ?? $raw;
    }

    private function convert(string $skill, array $parts, array $extra = [])
    {
        return $this->postJson(self::BASE.'/exam-imports/convert', ['skill' => $skill, 'parts' => $parts] + $extra);
    }

    private function codes(array $issues): array
    {
        return array_values(array_unique(array_column($issues, 'code')));
    }

    /** Native commit parts built from a convert result (skipped groups removed). */
    private function commitParts(array $draft): array
    {
        return array_map(fn ($p) => [
            'part_number' => $p['part_number'], 'passage' => $p['passage'],
            'groups' => array_values(array_map(
                fn ($g) => array_intersect_key($g, array_flip(['question_type', 'title', 'instruction', 'payload', 'questions'])),
                array_filter($p['groups'], fn ($g) => ! $g['skipped']),
            )),
        ], $draft['parts']);
    }

    private function draft(string $skill, string $file): array
    {
        return $this->convert($skill, $this->sample($file))->assertOk()->json('data');
    }

    private function commit(array $parts, array $extra = [], string $skill = 'READING')
    {
        return $this->postJson(self::BASE.'/exam-imports', ['skill' => $skill, 'confirm_original' => true, 'parts' => $parts] + $extra);
    }

    // ---- convert ----

    public function test_convert_reading_maps_every_group_type_and_is_pure(): void
    {
        $before = [Passage::count(), QuestionGroup::count(), AuditLog::count()];
        $res = $this->convert('READING', $this->sample('reference-reading-tests.json'))->assertOk();
        $this->assertSame($before, [Passage::count(), QuestionGroup::count(), AuditLog::count()]);
        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));

        $parts = $res->json('data.parts');
        $this->assertSame([1, 2], array_column($parts, 'part_number'));
        $this->assertStringStartsWith('import:', $parts[0]['source']);

        $p1 = $parts[0]['groups'];
        $this->assertSame(['TRUE_FALSE_NOT_GIVEN', 'SUMMARY_COMPLETION', 'MULTIPLE_CHOICE_SINGLE'], array_column($p1, 'question_type'));
        $this->assertSame('True / False / Not Given', $p1[0]['title']);
        $this->assertSame('NOT_GIVEN', $p1[0]['questions'][1]['answers'][0]['value']);
        $this->assertSame('The lighthouse was built before 1860.', $p1[0]['questions'][0]['payload']['statement']);
        $this->assertStringContainsString('[[1]]', $p1[1]['payload']['template']);
        $this->assertStringNotContainsString('{4}', $p1[1]['payload']['template']);
        $this->assertSame(2, $p1[1]['payload']['max_words']);
        $this->assertSame(['forty', '40'], array_column($p1[1]['questions'][1]['answers'], 'value'));
        $this->assertSame('B', $p1[2]['questions'][0]['answers'][0]['value']);
        $this->assertSame(['label' => 'B', 'text' => 'Radar replaced it'], $p1[2]['questions'][0]['payload']['options'][1]);
        $this->assertStringContainsString('<p>The lighthouse', $parts[0]['passage']['body']);

        $p2 = $parts[1]['groups'];
        $this->assertSame(
            ['MATCHING_HEADINGS', 'YES_NO_NOT_GIVEN', 'MATCHING_FEATURES', 'SUMMARY_COMPLETION', 'MULTIPLE_CHOICE_MULTI', 'MULTIPLE_CHOICE_SINGLE'],
            array_column($p2, 'question_type'),
        );
        $this->assertSame('Paragraph A', $p2[0]['questions'][0]['payload']['prompt']);
        $this->assertSame('B', $p2[0]['questions'][1]['payload']['paragraph']);
        $this->assertSame('ii', $p2[0]['questions'][0]['answers'][0]['value']);
        $this->assertFalse($p2[0]['payload']['options_reusable']);
        $body = $parts[1]['passage']['body'];
        $this->assertStringNotContainsString('{14}', $body);
        $this->assertStringContainsString('<p><strong>A</strong> Early towns', $body);
        $this->assertSame('Dr Hale', $p2[2]['payload']['options'][0]['text']);
        $this->assertSame('B', $p2[2]['questions'][0]['answers'][0]['value']);
        $this->assertContains('MATCHING_INFORMATION', $p2[2]['alternatives']);
        $this->assertSame('A', $p2[3]['questions'][0]['answers'][0]['value']);
        $this->assertCount(5, $p2[3]['payload']['word_bank']);
        $this->assertSame(2, $p2[4]['payload']['select_count']);
        $this->assertSame(['A', 'E'], [$p2[4]['questions'][0]['answers'][0]['value'], $p2[4]['questions'][1]['answers'][0]['value']]);
        $this->assertSame('Multiple choice (several answers)', $p2[4]['title']);

        $codes = $this->codes(array_merge($parts[0]['issues'], $parts[1]['issues']));
        foreach (['time_ignored', 'tri_state_default_key', 'dropdown_downgraded', 'field_ignored', 'numbering_recomputed'] as $code) {
            $this->assertContains($code, $codes, $code);
        }
        $this->assertTrue($parts[0]['importable'] && $parts[1]['importable']);
    }

    public function test_convert_listening_flags_audio_and_maps_types(): void
    {
        $parts = $this->draft('LISTENING', 'reference-listening-tests.json')['parts'];
        $this->assertSame([1, 3], array_column($parts, 'part_number'));
        $this->assertNull($parts[0]['passage']['body']);
        $this->assertStringContainsString('Receptionist', $parts[0]['passage']['transcript']);
        $codes = $this->codes($parts[0]['issues']);
        $this->assertContains('audio_missing', $codes);
        $this->assertContains('audio_url_ignored', $codes);
        $this->assertSame('NOTE_TABLE_FLOWCHART_COMPLETION', $parts[0]['groups'][0]['question_type']);
        $this->assertContains('FORM_COMPLETION', $parts[0]['groups'][0]['alternatives']);
        $this->assertStringContainsString('<table>', $parts[0]['groups'][0]['payload']['template']);
        $this->assertSame('MATCHING', $parts[1]['groups'][0]['question_type']);
        $this->assertSame(1, $parts[1]['groups'][2]['payload']['max_words']);
    }

    public function test_convert_reports_lossy_and_invalid_cases_without_failing(): void
    {
        $part = [
            'format' => 'ielts-single-test', 'type' => 'Reading', 'title' => '', 'part_number' => 1,
            'passage' => '<p>Text <img src="x.png"> <script>alert(1)</script><span style="color:red">red</span></p><table><tr><td>t</td></tr></table>',
            'groups' => [
                ['type' => 'TELEPORT', 'questions' => [['number' => 1, 'answer' => 'A']]],
                ['type' => 'MCQ', 'instruction' => 'Pick', 'questions' => [['number' => 2, 'question' => 'Q?', 'options' => ['a1', 'b1'], 'answer' => 'zzz']]],
                ['type' => 'FILL_BLANKS', 'instruction' => 'Fill in', 'paragraph' => '<p>x {3} y {4}</p>', 'questions' => [['number' => 3, 'answer' => ['one two three']]]],
                ['type' => 'MATCH_TABLE', 'choices' => ['A', 'B'], 'questions' => [['number' => 5, 'question' => 's', 'answer' => 'A']]],
            ],
        ];
        $p = $this->convert('READING', [$part])->assertOk()->json('data.parts.0');
        $codes = $this->codes($p['issues']);
        foreach (['title_missing', 'image_dropped', 'html_downgraded', 'unknown_type', 'answer_not_in_options', 'placeholder_orphan', 'max_words_inferred', 'legend_missing'] as $c) {
            $this->assertContains($c, $codes, $c);
        }
        $this->assertSame('Part 1', $p['passage']['title']);
        $this->assertStringNotContainsString('script', $p['passage']['body']);
        $this->assertStringNotContainsString('<img', $p['passage']['body']);
        $this->assertTrue($p['groups'][0]['skipped']);
        $this->assertFalse($p['groups'][1]['skipped']);
        $this->assertSame([], $p['groups'][1]['questions'][0]['answers']);
        $this->assertSame('Option A', $p['groups'][3]['payload']['options'][0]['text']);
        $this->assertSame('parts.0.groups.0', collect($p['issues'])->firstWhere('code', 'unknown_type')['path']);
    }

    public function test_convert_match_table_keeps_option_texts_heading_and_table_display(): void
    {
        $part = [
            'format' => 'ielts-single-test', 'type' => 'Reading', 'title' => 'T', 'part_number' => 2, 'passage' => '<p>Text</p>',
            'groups' => [[
                'type' => 'MATCH_TABLE', 'instruction' => 'Choose the correct researcher, A-D, for each statement.',
                'choices' => ['A', 'B', 'C', 'D'],
                'imgContent' => '<table><tr><td>List of Researchers</td></tr><tr><td>A. Elizabeth Blackburn</td></tr><tr><td>B. Dr Michael Fossil</td></tr><tr><td>C. Dr Elissa Appel</td></tr><tr><td>D. Dr Christian Werner</td></tr></table>',
                'questions' => [['number' => 21, 'question' => 'Consuming too much food', 'answer' => 'A']],
            ]],
        ];
        $g = $this->convert('READING', [$part])->assertOk()->json('data.parts.0.groups.0');
        $this->assertSame('TABLE', $g['payload']['display']);
        $this->assertSame('List of Researchers', $g['payload']['options_heading']);
        $this->assertSame(['label' => 'A', 'text' => 'Elizabeth Blackburn'], $g['payload']['options'][0]);
        $this->assertSame('Dr Christian Werner', $g['payload']['options'][3]['text']);
    }

    public function test_convert_skill_rules_and_overrides(): void
    {
        $tfng = ['format' => 'ielts-single-test', 'type' => 'Listening', 'title' => 'L', 'part_number' => 1, 'groups' => [
            ['type' => 'TFNG', 'questions' => [['number' => 1, 'question' => 's', 'answer' => 'TRUE']]],
        ]];
        $p = $this->convert('LISTENING', [$tfng])->assertOk()->json('data.parts.0');
        $this->assertContains('type_not_allowed_for_skill', $this->codes($p['issues']));
        $this->assertTrue($p['groups'][0]['skipped']);

        $p = $this->convert('READING', [$tfng])->assertOk()->json('data.parts.0');
        $this->assertFalse($p['importable']);
        $this->assertContains('skill_mismatch', $this->codes($p['issues']));
        $this->assertSame([], $p['groups']);

        $fill = ['type' => 'Reading', 'title' => 'R', 'part_number' => 5, 'groups' => [
            ['type' => 'FILL_BLANKS', 'instruction' => 'ONE WORD ONLY', 'paragraph' => 'A {1}', 'questions' => [['number' => 1, 'answer' => ['x']]]],
        ]];
        $this->assertContains('part_number_invalid', $this->codes($this->convert('READING', [$fill])->json('data.parts.0.issues')));

        $long = $fill;
        $long['part_number'] = 1;
        $long['groups'][0]['questions'][0]['answer'] = ['two words'];
        $issue = collect($this->convert('READING', [$long])->json('data.parts.0.issues'))->firstWhere('code', 'validation_failed');
        $this->assertSame('parts.0.groups.0.questions.0.answers', $issue['path']);

        $fill['part_number'] = 2;
        $res = $this->convert('READING', [$fill], ['type_overrides' => ['0.0' => 'SENTENCE_COMPLETION']])->assertOk();
        $this->assertSame('SENTENCE_COMPLETION', $res->json('data.parts.0.groups.0.question_type'));
        $this->assertSame('SUMMARY_COMPLETION', $res->json('data.parts.0.groups.0.detected_type'));
        $res = $this->convert('READING', [$fill], ['type_overrides' => ['0.0' => 'MATCHING_HEADINGS']])->assertOk();
        $this->assertSame('SUMMARY_COMPLETION', $res->json('data.parts.0.groups.0.question_type'));
        $this->assertContains('type_override_invalid', $this->codes($res->json('data.parts.0.issues')));

        $twice = $this->convert('READING', [$fill, $fill])->assertOk();
        $this->assertContains('part_number_duplicate', $this->codes($twice->json('data.parts.1.issues')));
        $this->assertFalse($twice->json('data.parts.1.importable'));
    }

    public function test_convert_validation_and_caps(): void
    {
        $this->convert('READING', [])->assertStatus(422)->assertJsonValidationErrors('parts');
        $this->postJson(self::BASE.'/exam-imports/convert', ['skill' => 'WRITING', 'parts' => [[]]])->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->convert('READING', array_fill(0, 9, ['title' => 'x']))->assertStatus(422)->assertJsonValidationErrors('parts');
        $this->convert('READING', [['groups' => array_fill(0, 31, ['type' => 'TFNG'])]])->assertStatus(422)->assertJsonValidationErrors('parts.0.groups');
        $q = array_fill(0, 61, ['number' => 1]);
        $this->convert('READING', [['groups' => [['type' => 'TFNG', 'questions' => $q]]]])->assertStatus(422)->assertJsonValidationErrors('parts.0.groups.0.questions');
        config(['exam.import.max_kb' => 1]);
        $this->convert('READING', [['title' => str_repeat('a', 3000)]])->assertStatus(413);
    }

    // ---- commit ----

    public function test_commit_creates_draft_bank_items_with_source_confirmation_and_audit(): void
    {
        $draft = $this->draft('READING', 'reference-reading-tests.json');
        $res = $this->commit($this->commitParts($draft))->assertCreated();

        $res->assertJsonPath('data.dry_run', false)->assertJsonPath('data.created.passages', 2)->assertJsonPath('data.created.groups', 9);
        $this->assertNull($res->json('data.exam_set'));
        $this->assertSame(2, Passage::count());
        $this->assertSame(9, QuestionGroup::count());
        $passage = Passage::query()->orderBy('id')->first();
        $this->assertSame('DRAFT', $passage->status->value);
        $this->assertSame($draft['parts'][0]['source'], $passage->source);
        $this->assertNotNull($passage->original_content_confirmed_at);
        $this->assertSame('BOTH', $passage->module->value);
        $group = QuestionGroup::query()->where('question_type', 'TRUE_FALSE_NOT_GIVEN')->first();
        $this->assertSame('DRAFT', $group->status->value);
        $this->assertSame($passage->source, $group->source);
        $this->assertSame(3, $group->questions()->count());

        $row = $this->audit('exam_import.committed');
        $this->assertSame(9, $row->after['counts']['groups']);
        $this->assertStringNotContainsString('lighthouse', json_encode($row->after));
    }

    public function test_commit_dry_run_stores_nothing(): void
    {
        $draft = $this->draft('READING', 'reference-reading-tests.json');
        $res = $this->commit($this->commitParts($draft), ['dry_run' => true, 'target' => ['mode' => 'new_set']])->assertOk();
        $res->assertJsonPath('data.dry_run', true)->assertJsonPath('data.created.groups', 9);
        $this->assertSame([0, 0, 0], [Passage::count(), QuestionGroup::count(), ExamSet::count()]);
        $this->assertSame(0, AuditLog::query()->where('action', 'exam_import.committed')->count());
    }

    public function test_commit_duplicate_is_a_409_unless_allowed(): void
    {
        $parts = $this->commitParts($this->draft('READING', 'reference-reading-tests.json'));
        $this->commit($parts)->assertCreated();

        $dup = $this->convert('READING', $this->sample('reference-reading-tests.json'))->json('data.parts.0.duplicate');
        $this->assertNotNull($dup['passage_id']);

        $this->commit($parts)->assertStatus(409)->assertJsonPath('reason', 'import_duplicate')->assertJsonCount(2, 'data.duplicates');
        $this->assertSame(2, Passage::count());

        $this->commit($parts, ['allow_duplicate' => true])->assertCreated();
        $this->assertSame(4, Passage::count());
    }

    public function test_commit_is_atomic_when_a_later_group_is_invalid(): void
    {
        $parts = $this->commitParts($this->draft('READING', 'reference-reading-tests.json'));
        $parts[1]['groups'][2]['payload']['options'] = [['label' => 'A', 'text' => 'only one']]; // matching needs 2+ options
        $res = $this->commit($parts)->assertStatus(422);
        $this->assertTrue(collect(array_keys($res->json('errors')))->contains(fn ($k) => str_starts_with($k, 'parts.1.groups.2.')), json_encode($res->json('errors')));
        $this->assertSame([0, 0], [Passage::count(), QuestionGroup::count()]);
    }

    public function test_commit_validation(): void
    {
        $parts = $this->commitParts($this->draft('READING', 'reference-reading-tests.json'));
        $this->postJson(self::BASE.'/exam-imports', ['skill' => 'READING', 'parts' => $parts])->assertStatus(422)->assertJsonValidationErrors('confirm_original');
        $this->postJson(self::BASE.'/exam-imports', ['skill' => 'READING', 'parts' => $parts, 'confirm_original' => false])->assertStatus(422)->assertJsonValidationErrors('confirm_original');
        $this->commit($parts, ['target' => ['mode' => 'existing_version']])->assertStatus(422)->assertJsonValidationErrors(['target.set_id', 'target.version']);

        $bad = $parts;
        $bad[0]['part_number'] = 4; // Reading has parts 1..3
        $this->commit($bad)->assertStatus(422)->assertJsonValidationErrors('parts.0.part_number');
        $bad = $parts;
        $bad[1]['part_number'] = 1;
        $this->commit($bad)->assertStatus(422)->assertJsonValidationErrors('parts.1.part_number');
        $bad = $parts;
        $bad[0]['groups'][0]['question_type'] = 'NOPE';
        $this->commit($bad)->assertStatus(422)->assertJsonValidationErrors('parts.0.groups.0.question_type');
        $this->assertSame(0, Passage::count());
    }

    public function test_commit_sanitizes_the_passage_body(): void
    {
        $parts = $this->commitParts($this->draft('READING', 'reference-reading-tests.json'));
        $parts[0]['passage']['body'] = '<p onclick="x()">Hi<script>alert(1)</script><img src=x onerror=alert(1)></p><iframe src="//e"></iframe>';
        $this->commit([$parts[0]])->assertCreated();
        $this->assertSame('<p>Hi</p>', Passage::query()->first()->body);
    }

    public function test_commit_new_set_composes_a_draft_version_and_can_append(): void
    {
        $parts = $this->commitParts($this->draft('READING', 'reference-reading-tests.json'));
        $res = $this->commit($parts, ['target' => ['mode' => 'new_set', 'title' => 'Imported reading']])->assertCreated();
        $set = ExamSet::query()->where('public_id', $res->json('data.exam_set.id'))->firstOrFail();
        $this->assertSame('SKILL_TEST', $set->kind->value);
        $this->assertSame('DRAFT', $set->status->value);
        $section = $set->versions()->first()->sections()->first();
        $this->assertSame(['Part 1', 'Part 2'], $section->parts()->orderBy('position')->pluck('label')->all());
        $this->assertSame(3, $section->parts()->orderBy('position')->first()->items()->count());

        $one = $this->commit([$parts[0]], ['allow_duplicate' => true, 'target' => ['mode' => 'new_set']])->assertCreated();
        $this->assertSame('The Old Lighthouse', $one->json('data.exam_set.title'));
        $oneSet = ExamSet::query()->where('public_id', $one->json('data.exam_set.id'))->first();
        $this->assertSame('PART_TEST', $oneSet->kind->value);

        $target = ['mode' => 'existing_version', 'set_id' => $oneSet->public_id, 'version' => 1];
        $this->commit([$parts[1]], ['allow_duplicate' => true, 'target' => $target])->assertCreated();
        $this->assertSame(2, $oneSet->versions()->first()->sections()->first()->parts()->count());

        $listening = [['part_number' => 1, 'passage' => ['title' => 'L'], 'groups' => [['question_type' => 'SHORT_ANSWER', 'title' => 'g', 'payload' => ['max_words' => 2], 'questions' => [['payload' => ['prompt' => 'p'], 'answers' => [['value' => 'a']]]]]]]];
        $this->commit($listening, ['target' => $target], 'LISTENING')->assertStatus(422)->assertJsonValidationErrors('target.set_id');
        $this->commit([$parts[0]], ['allow_duplicate' => true, 'target' => ['mode' => 'existing_version', 'set_id' => str_repeat('Z', 26), 'version' => 1]])->assertNotFound();
    }

    public function test_listening_import_links_an_uploaded_audio_asset(): void
    {
        $asset = $this->postJson(self::BASE.'/media', ['kind' => 'AUDIO', 'file' => $this->audioUpload(), 'confirm_original' => true])->assertCreated()->json('data.id');

        $parts = $this->sample('reference-listening-tests.json');
        $parts[0]['audio_asset_id'] = $asset;
        $draft = $this->convert('LISTENING', $parts)->assertOk()->json('data');
        $this->assertSame($asset, $draft['parts'][0]['passage']['audio_asset_id']);
        $this->assertNotContains('audio_missing', $this->codes($draft['parts'][0]['issues']));
        $this->assertContains('audio_missing', $this->codes($draft['parts'][1]['issues']));

        $this->commit($this->commitParts($draft), ['target' => ['mode' => 'new_set', 'title' => 'Imported listening']], 'LISTENING')
            ->assertCreated()->assertJsonPath('data.created.passages', 2);
        $first = Passage::query()->where('title', 'Booking a Museum Visit')->first();
        $this->assertNotNull($first->audio_asset_id);
        $this->assertNull($first->body);
        $this->assertStringContainsString('Receptionist', $first->transcript);
        $this->assertNull(Passage::query()->where('title', 'A Talk on Local Gardens')->first()->audio_asset_id);
        $this->assertSame('DRAFT', $first->status->value);

        $parts[1]['audio_asset_id'] = str_repeat('0', 26);
        $this->assertContains('audio_asset_not_found', $this->codes($this->convert('LISTENING', $parts)->json('data.parts.1.issues')));
        $bad = $this->commitParts($draft);
        $bad[0]['passage']['audio_asset_id'] = str_repeat('0', 26);
        $this->commit($bad, ['allow_duplicate' => true], 'LISTENING')->assertStatus(422)->assertJsonValidationErrors('parts.0.passage.audio_asset_id');
    }

    // ---- explanations and mark_ready ----

    private function miniPart(array $over = []): array
    {
        return $over + [
            'format' => 'ielts-single-test', 'type' => 'reading', 'part_number' => 1, 'title' => 'Mini part',
            'passage' => '<p>Some passage text.</p>',
            'explanation' => '<p onclick="x()">Q1 <strong>FALSE</strong></p><script>alert(1)</script><table><tr><td colspan="2">row</td></tr></table>',
            'explanations' => ['1' => 'Because the text says so.'],
            'groups' => [[
                'type' => 'TFNG', 'instruction' => 'Do the statements agree?',
                'questions' => [['number' => 1, 'question' => 'It is a text.', 'answer' => 'FALSE'], ['number' => 2, 'question' => 'It is long.', 'answer' => 'TRUE']],
            ]],
        ];
    }

    public function test_convert_keeps_a_sanitised_explanation_and_per_question_lines_without_a_dropped_warning(): void
    {
        $res = $this->convert('READING', [$this->miniPart()])->assertOk();
        $part = $res->json('data.parts.0');
        $this->assertNotContains('explanation_dropped', $this->codes($part['issues']));
        $html = $part['passage']['explanation_html'];
        $this->assertStringContainsString('<strong>FALSE</strong>', $html);
        $this->assertStringContainsString('<table>', $html);
        $this->assertStringNotContainsString('script', $html);
        $this->assertStringNotContainsString('onclick', $html);
        $this->assertSame(['en' => 'Because the text says so.'], $part['groups'][0]['questions'][0]['explanation']);
        $this->assertArrayNotHasKey('explanation', $part['groups'][0]['questions'][1]);

        // The explanation is not part of the idempotency hash.
        $other = $this->convert('READING', [$this->miniPart(['explanation' => '<p>Different</p>', 'explanations' => []])])->assertOk();
        $this->assertSame($part['source'], $other->json('data.parts.0.source'));
    }

    public function test_commit_stores_the_explanation_and_the_admin_resource_exposes_it(): void
    {
        $draft = $this->convert('READING', [$this->miniPart()])->assertOk()->json('data');
        $parts = $this->commitParts($draft);
        $parts[0]['groups'][0]['questions'][0]['explanation'] = $draft['parts'][0]['groups'][0]['questions'][0]['explanation'];
        $parts[0]['passage']['explanation_html'] = '<p>Stored <em>rich</em></p><script>x</script>';
        $this->commit($parts)->assertCreated();

        $passage = Passage::query()->first();
        $this->assertSame('<p>Stored <em>rich</em></p>', $passage->explanation_html);
        $this->assertSame('Because the text says so.', QuestionGroup::query()->first()->questions()->first()->explanation->body['en']);
        $this->getJson(self::BASE.'/passages/'.$passage->public_id)->assertOk()->assertJsonPath('data.explanation_html', '<p>Stored <em>rich</em></p>');

        $this->patchJson(self::BASE.'/passages/'.$passage->public_id, ['explanation_html' => '<h4>New</h4><img src=x>'])->assertOk()
            ->assertJsonPath('data.explanation_html', '<h4>New</h4>');
    }

    public function test_mark_ready_makes_a_complete_part_ready_atomically_and_put_keeps_the_source(): void
    {
        $draft = $this->convert('READING', [$this->miniPart()])->assertOk()->json('data');
        $this->commit($this->commitParts($draft), ['mark_ready' => true])->assertCreated();
        $passage = Passage::query()->first();
        $group = QuestionGroup::query()->first();
        $this->assertSame('READY', $passage->status->value);
        $this->assertSame('READY', $group->status->value);

        $body = $this->getJson(self::BASE.'/question-groups/'.$group->public_id)->assertOk()->json('data');
        $this->putJson(self::BASE.'/question-groups/'.$group->public_id, [
            'skill' => 'READING', 'module' => 'BOTH', 'question_type' => 'TRUE_FALSE_NOT_GIVEN', 'passage_id' => $passage->public_id,
            'title' => $body['title'], 'payload' => $body['payload'], 'status' => 'READY',
            'questions' => array_map(fn ($q) => ['payload' => $q['payload'], 'answers' => $q['answers']], $body['questions']),
        ])->assertOk();
        $this->assertSame($passage->source, $group->fresh()->source);
        $this->assertStringStartsWith('import:', $group->fresh()->source);
    }

    public function test_mark_ready_with_an_incomplete_part_is_a_422_and_stores_nothing(): void
    {
        $draft = $this->convert('READING', [$this->miniPart()])->assertOk()->json('data');
        $parts = $this->commitParts($draft);
        $parts[0]['passage']['body'] = null;
        $this->commit($parts, ['mark_ready' => true])->assertStatus(422)->assertJsonValidationErrors(['parts.0.passage.body']);
        $this->assertSame(0, Passage::count());
        $this->assertSame(0, QuestionGroup::count());
    }
}
