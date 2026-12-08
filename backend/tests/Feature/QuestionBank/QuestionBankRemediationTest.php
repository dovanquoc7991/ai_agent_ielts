<?php

namespace Tests\Feature\QuestionBank;

use App\Enums\QuestionType;
use App\Models\AuditLog;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\QuestionGroup;
use App\Services\QuestionBank\MediaAssetService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;

/** Regression tests for the Sprint 7 security and code review findings (sanitizer, locks, QB-10, media, limits). */
class QuestionBankRemediationTest extends QuestionBankTestCase
{
    private const PASSAGES = self::BASE.'/passages';

    private const GROUPS = self::BASE.'/question-groups';

    private const MEDIA = self::BASE.'/media';

    private const SETS = self::BASE.'/exam-sets';

    private const ALLOWED_TAGS = ['p', 'br', 'strong', 'em', 'b', 'i', 'u', 'sup', 'sub', 'ul', 'ol', 'li', 'h3', 'h4', 'blockquote'];

    // ---- M1: body sanitizer (parsed DOM, rebuilt output) -----------------------------------------------------

    /** @return array<string, array{string, string|null}> input => expected stored body (null: only checked structurally) */
    public static function hostileBodies(): array
    {
        return [
            'attribute value hides a tag' => ['<p title="><img src=x onerror=alert(1)>">hi', '<p>hi</p>'],
            'single quoted variant' => ["<p title='><img src=x onerror=alert(1)>'>hi", '<p>hi</p>'],
            'uppercase tags and handlers' => ['<P ONCLICK=x>UP<STRONG STYLE="x">case</STRONG></P><SCRIPT>alert(1)</SCRIPT>', '<p>UP<strong>case</strong></p>'],
            'unclosed nested tags' => ['<p><strong><em>a', '<p><strong><em>a</em></strong></p>'],
            'script and style content dropped' => ['<style>p{background:url(javascript:x)}</style><script>alert(1)</script>text', 'text'],
            'javascript href' => ['<a href="javascript:alert(1)">click</a> <a href=\'JaVaScRiPt:x\'>two</a>', 'click two'],
            'svg math iframe object' => ['<svg><script>alert(1)</script><circle onload=x /></svg><math><mi>x</mi></math><iframe src="x">fb</iframe><object data=x>o</object>after', 'after'],
            'stray angle brackets and entities' => ['a < b && c > d &lt;script&gt;alert(1)&lt;/script&gt; &amp;', 'a &lt; b &amp;&amp; c &gt; d &lt;script&gt;alert(1)&lt;/script&gt; &amp;'],
            'broken tag opener' => ['<scr<script>ipt>alert(1)</scr</script>ipt>', null],
            'comment and cdata' => ['<!-- <img src=x onerror=1> --><p>ok</p><![CDATA[<img src=x onerror=1>]]>', null],
            'doctype with entity' => ['<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><p>&xxe;</p>', null],
            'allowed tags with attributes and br' => ['<p class="a" id=b>x<br/>y<br clear=all></p><ul><li style=x>1</li></ul><h3 onclick=1>H</h3>', '<p>x<br>y<br></p><ul><li>1</li></ul><h3>H</h3>'],
            'body tag and event on body' => ['<body onload=alert(1)><p>x</p>', '<p>x</p>'],
            'encoded payload stays text' => ['<p>&lt;img src=x onerror=alert(1)&gt;</p>', '<p>&lt;img src=x onerror=alert(1)&gt;</p>'],
            'non ascii text survives' => ['Xin chào <i>thế giới</i> đẹp', 'Xin chào <i>thế giới</i> đẹp'],
        ];
    }

    #[DataProvider('hostileBodies')]
    public function test_passage_body_is_rebuilt_from_a_parsed_dom_with_an_allow_list_and_no_attributes(string $input, ?string $expected): void
    {
        $res = $this->postJson(self::PASSAGES, [
            'skill' => 'READING', 'module' => 'BOTH', 'title' => 'T', 'status' => 'DRAFT', 'body' => $input,
        ])->assertCreated();

        $body = (string) $res->json('data.body');
        $this->assertSame($body, (string) Passage::where('public_id', $res->json('data.id'))->value('body'));
        if ($expected !== null) {
            $this->assertSame($expected, $body);
        }
        preg_match_all('/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/', $body, $m, PREG_SET_ORDER);
        foreach ($m as [$whole, $tag, $rest]) {
            $this->assertContains($tag, self::ALLOWED_TAGS, "non-allow-listed tag in: $body");
            $this->assertSame('', trim($rest, ' /'), "attribute in: $body");
        }
        foreach (['javascript:', '<img', '<script', '<svg', '<iframe', '<style', '/etc/passwd'] as $needle) {
            $this->assertStringNotContainsStringIgnoringCase($needle, $body);
        }
        // Re-saving a stored body is a fixed point (the READY check and partial updates re-run the sanitizer).
        $again = $this->patchJson(self::PASSAGES.'/'.$res->json('data.id'), ['title' => 'T2'])->assertOk();
        $this->assertSame($body, (string) $again->json('data.body'));
    }

    // ---- M2 / finding 4: publish locks everything it validates, in a fixed order, before it validates ----------

    public function test_publish_locks_groups_passages_and_media_in_id_order_before_any_plain_read_or_validation(): void
    {
        $passage = $this->listeningPassage();
        $first = $this->readyGroup(['skill' => 'LISTENING', 'title' => 'First'], 2);
        $second = $this->readyGroup(['skill' => 'LISTENING', 'title' => 'Second'], 2);
        $set = $this->newSet(['skill' => 'LISTENING', 'title' => 'Listening practice']);
        $this->putVersion($set, ['allowed_modes' => ['SKILL_TEST'], 'sections' => [[
            'skill' => 'LISTENING', 'title' => 'Listening',
            'parts' => [['label' => 'Section 1', 'passage_id' => $passage->public_id, 'items' => [
                ['question_group_id' => $second->public_id], ['question_group_id' => $first->public_id],
            ]]],
        ]]])->assertOk();

        $queries = [];
        DB::listen(function ($q) use (&$queries) {
            $queries[] = strtolower($q->sql);
        });
        $this->publish($set)->assertOk();

        $bank = '/from `(passages|question_groups|media_assets|questions|question_answers|question_explanations)`/';
        $locks = [];
        foreach ($queries as $i => $sql) {
            if (preg_match($bank, $sql, $m) && str_contains($sql, 'for update')) {
                $locks[$m[1]] = $i;
                $this->assertStringContainsString('order by `id` asc', $sql, "lock on {$m[1]} is not in id order");
            }
        }
        $this->assertEqualsCanonicalizing(['passages', 'question_groups', 'media_assets'], array_keys($locks));
        $this->assertLessThan($locks['passages'], $locks['question_groups'], 'groups are locked before passages');
        $this->assertLessThan($locks['media_assets'], $locks['passages'], 'passages are locked before media');

        $lastLock = max($locks);
        foreach ($queries as $i => $sql) {
            if ($i < $lastLock && preg_match($bank, $sql) && ! str_contains($sql, 'for update')) {
                $this->fail("plain read of bank content before all locks were taken (would pin the REPEATABLE READ snapshot): $sql");
            }
        }
        $firstValidationRead = null;
        foreach ($queries as $i => $sql) {
            if (str_contains($sql, 'from `questions`') || str_contains($sql, 'from `question_answers`')) {
                $firstValidationRead = $i;
                break;
            }
        }
        $this->assertNotNull($firstValidationRead);
        $this->assertGreaterThan($lastLock, $firstValidationRead, 'issues() ran before the locks were held');
        // The freeze (update) comes after validation.
        $freeze = array_keys(array_filter($queries, fn ($sql) => str_starts_with($sql, 'update `passages` set `frozen_at`')));
        $this->assertNotEmpty($freeze);
        $this->assertGreaterThan($firstValidationRead, $freeze[0]);
    }

    // ---- finding 2: a revision of a frozen passage is a DRAFT ----------------------------------------------

    public function test_revising_a_frozen_passage_creates_a_draft_even_when_ready_is_sent(): void
    {
        $passage = Passage::factory()->create(['frozen_at' => now()]);
        $this->patchJson(self::PASSAGES."/{$passage->public_id}", ['title' => 'Edited', 'status' => 'READY'])->assertCreated()
            ->assertJsonPath('data.status', 'DRAFT')->assertJsonPath('data.revision', 2);
        $this->assertSame('READY', $passage->fresh()->status->value);
    }

    // ---- finding 3: passage skill must match the section; skill cannot change under attached content ------------

    public function test_publish_rejects_a_passage_whose_skill_differs_from_the_section_skill(): void
    {
        $passage = Passage::factory()->create();
        $set = $this->publishableSet($passage);
        $passage->forceFill(['skill' => 'LISTENING'])->save(); // drift behind the API's back

        $res = $this->publish($set)->assertStatus(422)->assertJsonPath('reason', 'publish_validation_failed');
        $messages = $res->json('errors')['sections.0.parts.0'] ?? [];
        $this->assertStringContainsString('is a LISTENING passage but the section is READING', implode(' ', $messages));
        $this->assertNull(ExamVersion::first()->published_at);
        $this->assertNull($passage->fresh()->frozen_at);
    }

    public function test_the_skill_of_a_passage_attached_to_a_group_or_part_cannot_change_in_place(): void
    {
        $withGroup = Passage::factory()->create();
        $this->readyGroup(['passage_id' => $withGroup->id]);
        $this->patchJson(self::PASSAGES."/{$withGroup->public_id}", ['skill' => 'LISTENING', 'status' => 'DRAFT'])
            ->assertStatus(422)->assertJsonValidationErrors('skill');

        $withPart = Passage::factory()->create();
        $this->publishableSet($withPart);
        $this->patchJson(self::PASSAGES."/{$withPart->public_id}", ['skill' => 'LISTENING', 'status' => 'DRAFT'])
            ->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->assertSame('READING', $withPart->fresh()->skill->value);

        $free = Passage::factory()->create();
        $this->patchJson(self::PASSAGES."/{$free->public_id}", ['skill' => 'LISTENING', 'status' => 'DRAFT'])->assertOk()->assertJsonPath('data.skill', 'LISTENING');
        // Sending the same skill is not a change.
        $this->patchJson(self::PASSAGES."/{$withGroup->public_id}", ['skill' => 'READING', 'title' => 'Same skill'])->assertOk();
    }

    // ---- M3 / finding 5 / L1: QB-10 integrity ---------------------------------------------------------------

    public function test_changing_passage_content_in_place_withdraws_the_confirmation_unless_it_is_confirmed_again(): void
    {
        $passage = Passage::factory()->create();
        $url = self::PASSAGES."/{$passage->public_id}";

        $this->patchJson($url, ['title' => 'Only the title'])->assertOk();
        $this->assertNotNull($passage->fresh()->original_content_confirmed_at, 'a title edit keeps the confirmation');
        $this->patchJson($url, ['body' => $passage->body])->assertOk();
        $this->assertNotNull($passage->fresh()->original_content_confirmed_at, 'an identical body keeps the confirmation');

        $this->patchJson($url, ['body' => '<p>Different text.</p>'])->assertOk()->assertJsonPath('data.original_content_confirmed_at', null);
        $fresh = $passage->fresh();
        $this->assertNull($fresh->original_content_confirmed_at);
        $this->assertNull($fresh->original_content_confirmed_by);
        $log = $this->audit('passage.updated', $passage->id);
        $this->assertTrue($log->before['original_content_confirmed']);
        $this->assertFalse($log->after['original_content_confirmed']);

        $this->patchJson($url, ['body' => '<p>Third text.</p>', 'confirm_original' => true])->assertOk();
        $this->assertSame($this->admin->id, $passage->fresh()->original_content_confirmed_by);
        $this->assertTrue($this->audit('passage.updated', $passage->id)->after['original_content_confirmed']);

        $this->patchJson($url, ['transcript' => 'A new transcript'])->assertOk();
        $this->assertNull($passage->fresh()->original_content_confirmed_at, 'transcript is content too');
    }

    public function test_changing_group_questions_or_payload_in_place_withdraws_the_confirmation_unless_confirmed_again(): void
    {
        $created = $this->postJson(self::GROUPS, $this->groupBody(QuestionType::SENTENCE_COMPLETION))->assertCreated();
        $url = self::GROUPS.'/'.$created->json('data.id');
        $group = QuestionGroup::where('public_id', $created->json('data.id'))->firstOrFail();
        $this->assertNotNull($group->original_content_confirmed_at);

        $body = $this->groupBody(QuestionType::SENTENCE_COMPLETION);
        unset($body['confirm_original']);

        $this->putJson($url, ['title' => 'Renamed'] + $body)->assertOk();
        $this->assertNotNull($group->fresh()->original_content_confirmed_at, 'same content (new title) keeps the confirmation');

        $changedAnswer = $body;
        $changedAnswer['questions'][0]['answers'][0]['value'] = 'ten';
        $this->putJson($url, $changedAnswer)->assertOk()->assertJsonPath('data.original_content_confirmed_at', null);
        $this->assertNull($group->fresh()->original_content_confirmed_by);
        $log = $this->audit('question_group.updated', $group->id);
        $this->assertTrue($log->before['original_content_confirmed']);
        $this->assertFalse($log->after['original_content_confirmed']);

        $this->putJson($url, $changedAnswer + ['confirm_original' => true])->assertOk(); // identical content, confirmed again
        $this->assertNotNull($group->fresh()->original_content_confirmed_at);

        $changedPayload = $changedAnswer;
        $changedPayload['payload']['max_words'] = 3;
        $this->putJson($url, $changedPayload)->assertOk();
        $this->assertNull($group->fresh()->original_content_confirmed_at, 'a payload change withdraws it');

        $this->putJson($url, $changedPayload + ['confirm_original' => true])->assertOk();
        $moreQuestions = $changedPayload;
        $moreQuestions['questions'][] = ['payload' => ['prompt' => 'One more ____.'], 'answers' => [['value' => 'x']]];
        $this->putJson($url, $moreQuestions + ['confirm_original' => true])->assertOk();
        $this->assertNotNull($group->fresh()->original_content_confirmed_at, 'confirmed again in the same request');
        $this->assertTrue($this->audit('question_group.updated', $group->id)->after['original_content_confirmed']);
    }

    public function test_audit_snapshots_of_created_and_revised_content_show_the_confirmation_state(): void
    {
        $created = $this->postJson(self::PASSAGES, ['skill' => 'READING', 'module' => 'BOTH', 'title' => 'T', 'body' => '<p>x</p>', 'confirm_original' => true, 'status' => 'DRAFT'])->assertCreated();
        $this->assertTrue(AuditLog::where('action', 'passage.created')->latest('id')->first()->after['original_content_confirmed']);

        Passage::where('public_id', $created->json('data.id'))->update(['frozen_at' => now()]);
        $this->patchJson(self::PASSAGES.'/'.$created->json('data.id'), ['body' => '<p>y</p>'])->assertCreated();
        $this->assertFalse(AuditLog::where('action', 'passage.revised')->latest('id')->first()->after['original_content_confirmed']);
    }

    public function test_media_used_by_frozen_content_keeps_its_source_alt_text_and_confirmation(): void
    {
        $audio = MediaAsset::factory()->create(['alt_text' => ['en' => 'Intro']]);
        Passage::factory()->create(['skill' => 'LISTENING', 'body' => null, 'audio_asset_id' => $audio->id, 'frozen_at' => now()]);
        $url = self::MEDIA."/{$audio->public_id}";

        $this->patchJson($url, ['source' => 'Somebody else'])->assertStatus(409)->assertJsonPath('reason', 'media_frozen');
        $this->patchJson($url, ['alt_text' => ['en' => 'Changed']])->assertStatus(409)->assertJsonPath('reason', 'media_frozen');
        $this->patchJson($url, ['confirm_original' => false])->assertStatus(409)->assertJsonPath('reason', 'media_frozen');
        $fresh = $audio->fresh();
        $this->assertNotNull($fresh->original_content_confirmed_at);
        $this->assertSame('Authored by the content team', $fresh->source);
        $this->assertSame(['en' => 'Intro'], $fresh->alt_text);

        // Re-sending the current values, or confirming again, changes nothing and is allowed.
        $this->patchJson($url, ['source' => 'Authored by the content team', 'alt_text' => ['en' => 'Intro'], 'confirm_original' => true])->assertOk();

        $image = MediaAsset::factory()->image()->create();
        $this->readyGroup(['payload' => ['schema_version' => 1, 'image_asset_id' => $image->public_id, 'max_words' => 2], 'frozen_at' => now()]);
        $this->patchJson(self::MEDIA."/{$image->public_id}", ['confirm_original' => false])->assertStatus(409)->assertJsonPath('reason', 'media_frozen');
    }

    public function test_media_without_frozen_references_can_still_be_edited_and_unconfirmed(): void
    {
        $free = MediaAsset::factory()->create();
        $this->patchJson(self::MEDIA."/{$free->public_id}", ['source' => 'New source', 'confirm_original' => false])->assertOk();
        $this->assertNull($free->fresh()->original_content_confirmed_at);

        $draftOnly = MediaAsset::factory()->create();
        Passage::factory()->create(['skill' => 'LISTENING', 'body' => null, 'audio_asset_id' => $draftOnly->id]); // referenced, not frozen
        $this->patchJson(self::MEDIA."/{$draftOnly->public_id}", ['alt_text' => ['en' => 'Better'], 'confirm_original' => false])->assertOk();
        $this->assertNull($draftOnly->fresh()->original_content_confirmed_at);
    }

    // ---- L2: image fallback (no GD) and file serving ------------------------------------------------------------

    /** Minimal 16x16 baseline JPEG: JFIF, optional EXIF, SOF0, SOS with stuffed bytes, then the given tail. */
    private function jpeg(string $tail = "\xFF\xD9", string $exif = ''): string
    {
        return "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00".$exif
            ."\xFF\xC0\x00\x0B\x08\x00\x10\x00\x10\x01\x01\x11\x00"
            ."\xFF\xDA\x00\x08\x01\x01\x00\x00\x3F\x00\x12\x34\xFF\x00\x56".$tail;
    }

    public function test_jpeg_fallback_drops_everything_after_the_end_of_image_marker(): void
    {
        if (extension_loaded('gd')) {
            $this->markTestSkipped('GD re-encodes the image; the manual fallback is only used without GD.');
        }
        $payload = '<?php system($_GET[0]); ?>';
        $exif = "\xFF\xE1\x00\x0EExif\x00\x00SECRET";
        $res = $this->postJson(self::MEDIA, ['kind' => 'DIAGRAM', 'file' => UploadedFile::fake()->createWithContent('p.jpg', $this->jpeg("\xFF\xD9".$payload."\xFF\xD9more", $exif))])->assertCreated();

        $asset = MediaAsset::where('public_id', $res->json('data.id'))->firstOrFail();
        $stored = Storage::disk('local')->get($asset->path);
        $this->assertStringEndsWith("\x12\x34\xFF\x00\x56\xFF\xD9", $stored);
        $this->assertStringNotContainsString('system(', $stored);
        $this->assertStringNotContainsString('SECRET', $stored);
        $this->assertSame(hash('sha256', $stored), $asset->sha256);
        $this->assertSame(strlen($stored), $asset->size_bytes);
    }

    public function test_jpeg_fallback_refuses_an_image_without_an_end_of_image_marker(): void
    {
        if (extension_loaded('gd')) {
            $this->markTestSkipped('GD re-encodes the image; the manual fallback is only used without GD.');
        }
        $this->postJson(self::MEDIA, ['kind' => 'DIAGRAM', 'file' => UploadedFile::fake()->createWithContent('p.jpg', $this->jpeg(''))])
            ->assertStatus(422)->assertJsonValidationErrors('file');
        $this->assertSame(0, MediaAsset::count());
    }

    public function test_the_framework_storage_route_never_serves_exam_media_without_a_valid_signature(): void
    {
        $path = 'exam-media/audio/'.date('Y/m').'/secret.mp3';
        Storage::disk('local')->put($path, 'SECRET-AUDIO-BYTES');
        $this->app['auth']->forgetGuards(); // guest

        foreach (["/storage/$path", "/storage/$path?signature=abc&expires=1", "/storage/$path?upload=true"] as $url) {
            $res = $this->get($url);
            $this->assertContains($res->getStatusCode(), [403, 404], "$url answered {$res->getStatusCode()}");
            $this->assertStringNotContainsString('SECRET-AUDIO-BYTES', (string) $res->getContent());
        }
        $this->assertContains($this->put("/storage/$path", [])->getStatusCode(), [403, 404, 405]);
        $this->assertSame('SECRET-AUDIO-BYTES', Storage::disk('local')->get($path));
    }

    // ---- L3: preview with keys is audited ----------------------------------------------------------------------

    public function test_a_preview_with_answer_keys_writes_one_audit_row_with_ids_only(): void
    {
        $set = $this->publishableSet();
        $url = self::SETS."/{$set->public_id}/versions/1/preview";

        $this->getJson($url)->assertOk();
        $this->assertSame(0, AuditLog::where('action', 'exam_version.previewed_with_keys')->count());

        $this->getJson($url.'?include_keys=1&mode=SKILL_TEST')->assertOk();
        $rows = AuditLog::where('action', 'exam_version.previewed_with_keys')->get();
        $this->assertCount(1, $rows);
        $this->assertSame($this->admin->id, $rows[0]->actor_id);
        $this->assertEquals(['exam_set' => $set->public_id, 'version' => 1, 'mode' => 'SKILL_TEST'], $rows[0]->after); // MySQL JSON reorders keys
        $this->assertStringNotContainsString('answer 1', json_encode($rows[0]->toArray()));

        $this->getJson($url.'?include_keys=1')->assertOk();
        $this->assertSame(2, AuditLog::where('action', 'exam_version.previewed_with_keys')->count());
    }

    // ---- L4: publish fails with its audit row ------------------------------------------------------------------

    public function test_publish_rolls_back_when_its_audit_row_cannot_be_written_but_other_audits_stay_best_effort(): void
    {
        $passage = Passage::factory()->create();
        $group = $this->readyGroup();
        $set = $this->publishableSet($passage, $group);

        AuditLog::creating(function (AuditLog $log) {
            if ($log->action === 'exam_version.published') {
                throw new \RuntimeException('audit store down');
            }
        });
        $this->publish($set)->assertStatus(500);

        $this->assertSame('DRAFT', ExamVersion::first()->status->value);
        $this->assertNull($set->fresh()->current_version_id);
        $this->assertNull($passage->fresh()->frozen_at);
        $this->assertNull($group->fresh()->frozen_at);
        $this->assertSame(0, AuditLog::where('action', 'exam_version.published')->count());

        // Everything else keeps the old behaviour: an audit failure is reported, the request succeeds.
        AuditLog::creating(function (AuditLog $log) {
            if ($log->action === 'passage.created') {
                throw new \RuntimeException('audit store down');
            }
        });
        $this->postJson(self::PASSAGES, ['skill' => 'READING', 'module' => 'BOTH', 'title' => 'T', 'status' => 'DRAFT', 'body' => '<p>x</p>'])->assertCreated();
    }

    // ---- L5: the media file goes after the commit --------------------------------------------------------------

    public function test_the_media_file_is_deleted_only_after_the_surrounding_transaction_commits(): void
    {
        $service = app(MediaAssetService::class);
        $kept = MediaAsset::factory()->create();
        Storage::disk('local')->put($kept->path, 'bytes');
        try {
            DB::transaction(function () use ($service, $kept) {
                $service->delete($kept, $this->admin);
                Storage::disk('local')->assertExists($kept->path); // still there inside the transaction
                throw new \RuntimeException('rollback');
            });
        } catch (\RuntimeException) {
        }
        Storage::disk('local')->assertExists($kept->path);
        $this->assertModelExists($kept);

        $gone = MediaAsset::factory()->create();
        Storage::disk('local')->put($gone->path, 'bytes');
        DB::transaction(function () use ($service, $gone) {
            $service->delete($gone, $this->admin);
            Storage::disk('local')->assertExists($gone->path);
        });
        Storage::disk('local')->assertMissing($gone->path);
        $this->assertModelMissing($gone);
    }

    // ---- L5: throttles --------------------------------------------------------------------------------------

    public function test_publish_has_a_stricter_limit_and_validate_and_preview_share_their_own_bucket(): void
    {
        $set = $this->newSet();
        $publish = self::SETS."/{$set->public_id}/versions/1/publish";
        for ($i = 0; $i < 10; $i++) {
            $this->postJson($publish)->assertStatus(422); // empty version: refused, but it counts
        }
        $this->postJson($publish)->assertStatus(429);
        // Ordinary writes (admin-write, 60/min) are not affected by the publish bucket.
        $this->patchJson(self::SETS."/{$set->public_id}", ['title' => 'Still editable'])->assertOk();
    }

    public function test_validate_and_preview_are_throttled_separately_from_ordinary_writes(): void
    {
        $set = $this->publishableSet();
        for ($i = 0; $i < 15; $i++) {
            $this->getJson(self::SETS."/{$set->public_id}/versions/1/validate")->assertOk();
        }
        for ($i = 0; $i < 15; $i++) {
            $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview")->assertOk();
        }
        $this->getJson(self::SETS."/{$set->public_id}/versions/1/validate")->assertStatus(429);
        $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview")->assertStatus(429);
        $this->patchJson(self::SETS."/{$set->public_id}", ['title' => 'Still editable'])->assertOk(); // admin-write bucket is untouched
    }

    // ---- M4A sniffing --------------------------------------------------------------------------------------------

    private function box(string $type, string $payload): string
    {
        return pack('N', 8 + strlen($payload)).$type.$payload;
    }

    /** ISO base media file: ftyp (mp42), moov with one track of the given handler type, mdat. */
    private function mp4(string $handler = 'soun', bool $moov = true): string
    {
        $ftyp = $this->box('ftyp', 'mp42'.pack('N', 0).'isom'.'mp42');
        $hdlr = $this->box('hdlr', str_repeat("\0", 8).$handler.str_repeat("\0", 12)."Handler\0");
        $track = $moov ? $this->box('moov', $this->box('trak', $this->box('mdia', $hdlr))) : '';

        return $ftyp.$track.$this->box('mdat', str_repeat("\0", 400));
    }

    public function test_m4a_files_that_libmagic_reports_as_video_mp4_are_accepted_when_the_container_is_audio_only(): void
    {
        $res = $this->postJson(self::MEDIA, ['kind' => 'AUDIO', 'file' => UploadedFile::fake()->createWithContent('lesson.M4A', $this->mp4())])->assertCreated();
        $res->assertJsonPath('data.mime_type', 'audio/mp4');
        $this->assertStringEndsWith('.m4a', MediaAsset::where('public_id', $res->json('data.id'))->value('path'));
    }

    public function test_video_mp4_is_refused_by_handler_by_extension_and_by_missing_track_info(): void
    {
        $post = fn (string $name, string $bytes) => $this->postJson(self::MEDIA, ['kind' => 'AUDIO', 'file' => UploadedFile::fake()->createWithContent($name, $bytes)]);

        $post('movie.m4a', $this->mp4('vide'))->assertStatus(422)->assertJsonValidationErrors('file'); // a video track
        $post('lesson.mp4', $this->mp4())->assertStatus(422)->assertJsonValidationErrors('file'); // extension is not .m4a
        $post('lesson.m4a', $this->mp4('soun', false))->assertStatus(422)->assertJsonValidationErrors('file'); // no moov: cannot prove audio-only
        $post('lesson.m4a', "\x00\x00\x00\x10free\x00\x00\x00\x00".$this->mp4())->assertStatus(422); // first box is not ftyp
        $this->assertSame(0, MediaAsset::count());
    }

    // ---- finding 8: exam set updates ---------------------------------------------------------------------------

    public function test_a_part_test_becomes_a_full_mock_without_sending_skill_but_not_the_other_way_round(): void
    {
        $set = $this->newSet();
        $url = self::SETS."/{$set->public_id}";

        $this->patchJson($url, ['kind' => 'FULL_MOCK'])->assertOk()->assertJsonPath('data.kind', 'FULL_MOCK')->assertJsonPath('data.skill', null);
        $this->assertNull($set->fresh()->skill);

        $this->patchJson($url, ['kind' => 'PART_TEST'])->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->patchJson($url, ['kind' => 'FULL_MOCK', 'skill' => 'READING'])->assertStatus(422)->assertJsonValidationErrors('skill');
        $this->patchJson($url, ['kind' => 'PART_TEST', 'skill' => 'LISTENING'])->assertOk()->assertJsonPath('data.skill', 'LISTENING');
    }

    public function test_slug_null_on_a_locked_set_means_unchanged(): void
    {
        $set = $this->publishableSet();
        $this->publish($set)->assertOk();
        $slug = $set->fresh()->slug;
        $url = self::SETS."/{$set->public_id}";

        $this->patchJson($url, ['slug' => null, 'title' => 'Renamed after publish'])->assertOk();
        $fresh = ExamSet::find($set->id);
        $this->assertSame($slug, $fresh->slug);
        $this->assertSame('Renamed after publish', $fresh->title);

        $this->patchJson($url, ['slug' => 'another-slug'])->assertStatus(409)->assertJsonPath('reason', 'exam_set_locked');
        $this->patchJson($url, ['slug' => $slug])->assertOk();
    }
}
