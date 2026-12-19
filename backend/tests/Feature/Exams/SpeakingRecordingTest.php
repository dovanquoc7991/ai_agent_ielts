<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\RecordingDeleteReason;
use App\Enums\RecordingStatus;
use App\Enums\ResultStatus;
use App\Enums\ScoringSource;
use App\Enums\ScoringStatus;
use App\Enums\Skill;
use App\Models\AuditLog;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\Question;
use App\Models\QuestionGroup;
use App\Models\ScoringRecord;
use App\Models\SpeakingRecording;
use App\Models\User;
use App\Services\Speaking\RecordingService;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Monolog\Handler\TestHandler;

/** Sprint 11: Speaking recording pipeline (chunked upload, lock, playback, retention, examiner scoring). */
class SpeakingRecordingTest extends AttemptTestCase
{
    private const MIME = 'audio/webm;codecs=opus';

    /** @var array<int, Question> 1, 2 = Part 1; 3 = Part 2 cue card; 4 = Part 3 */
    private array $sq = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['exam.served_skills' => ['LISTENING', 'READING', 'SPEAKING']]);
        Storage::fake('recordings');
    }

    private function makeSpeaking(ExamMode $kind = ExamMode::SKILL_TEST): ExamSet
    {
        $set = ExamSet::factory()->create([
            'slug' => 'speaking-test-1', 'title' => 'Speaking test', 'kind' => $kind, 'skill' => Skill::SPEAKING, 'module' => Module::BOTH,
            'status' => PublicationStatus::PUBLISHED,
        ]);
        $version = ExamVersion::factory()->create([
            'exam_set_id' => $set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(),
            'allowed_modes' => [$kind->value], 'content_hash' => hash('sha256', 's'),
        ]);
        $section = ExamSection::factory()->create(['exam_version_id' => $version->id, 'skill' => Skill::SPEAKING, 'position' => 1, 'title' => 'Speaking']);
        $defs = [
            [QuestionType::SPEAKING_PART_1, [['prompt' => 'Where do you live?'], ['prompt' => 'What do you do?']]],
            [QuestionType::SPEAKING_PART_2, [['prompt' => 'Describe a person.', 'bullets' => ['who', 'what', 'how', 'why'], 'prep_seconds' => 60, 'response_seconds' => 120]]],
            [QuestionType::SPEAKING_PART_3, [['prompt' => 'Why do people learn?']]],
        ];
        $n = 0;
        foreach ($defs as $i => [$type, $questions]) {
            $part = ExamPart::factory()->create(['exam_section_id' => $section->id, 'position' => $i + 1, 'label' => 'Part '.($i + 1), 'passage_id' => null]);
            $group = QuestionGroup::factory()->create(['skill' => Skill::SPEAKING, 'question_type' => $type, 'payload' => ['schema_version' => 1, 'topic' => 'Topic'], 'frozen_at' => now()]);
            foreach ($questions as $k => $payload) {
                $this->sq[++$n] = Question::factory()->create(['question_group_id' => $group->id, 'position' => $k + 1, 'payload' => ['schema_version' => 1] + $payload]);
            }
            ExamItem::factory()->create(['exam_part_id' => $part->id, 'position' => 1, 'question_group_id' => $group->id, 'number_start' => null, 'number_end' => null]);
        }
        $set->update(['current_version_id' => $version->id]);
        $this->set = $set->fresh();

        return $this->set;
    }

    private function audio(int $bytes = 1000, string $fill = 'a'): string
    {
        return "\x1A\x45\xDF\xA3".str_repeat($fill, $bytes);
    }

    private function createTake(User $user, string $attempt, int $question, ?string $client = null, string $mime = self::MIME): TestResponse
    {
        return $this->actingAs($user)->postJson("/api/v1/attempts/$attempt/recordings", [
            'question_id' => $this->sq[$question]->public_id, 'client_recording_id' => $client ?? (string) Str::uuid(), 'mime_type' => $mime,
        ]);
    }

    private function take(User $user, string $attempt, int $question = 1): string
    {
        $res = $this->createTake($user, $attempt, $question);
        $this->assertSame(201, $res->getStatusCode(), $res->getContent());

        return $res->json('data.id');
    }

    private function putSeg(?User $user, string $rec, int $seq, string $body, string $type = self::MIME, ?string $sha = null): TestResponse
    {
        $headers = ['Content-Type' => $type] + ($sha !== null ? ['X-Segment-Sha256' => $sha] : []);
        $test = $user ? $this->actingAs($user) : $this;

        return $test->call('PUT', "/api/v1/recordings/$rec/segments/$seq", [], [], [], $this->transformHeadersToServerVars($headers), $body);
    }

    private function finalize(User $user, string $rec, array $body)
    {
        return $this->actingAs($user)->postJson("/api/v1/recordings/$rec/finalize", $body);
    }

    /** Creates a take for the question, uploads 3 segments and finalizes it. @return array{0: string, 1: string} recording id, bytes */
    private function record(User $user, string $attempt, int $question = 1, int $segments = 3): array
    {
        $rec = $this->take($user, $attempt, $question);
        $all = '';
        for ($i = 0; $i < $segments; $i++) {
            $body = $i === 0 ? $this->audio(500) : str_repeat(chr(66 + $i), 500);
            $this->putSeg($user, $rec, $i, $body)->assertOk();
            $all .= $body;
        }
        $this->finalize($user, $rec, ['segment_count' => $segments, 'total_bytes' => strlen($all), 'duration_ms' => 30000])->assertOk()->assertJsonPath('data.status', 'COMPLETE');

        return [$rec, $all];
    }

    private function started(?User $user = null): array
    {
        $user ??= $this->student();
        $this->makeSpeaking();

        return [$user, $this->begin($user)];
    }

    private function admin(): User
    {
        return User::factory()->admin()->create();
    }

    // ---------------------------------------------------------------------------------------------------------

    public function test_speaking_content_carries_timers_and_the_cue_card(): void
    {
        [$user, $id] = $this->started();
        $res = $this->actingAs($user)->getJson("/api/v1/attempts/$id")->assertOk();
        $parts = $res->json('data.content.sections.0.parts');
        $this->assertCount(3, $parts);

        $part1 = $parts[0]['items'][0]['group']['questions'][0];
        $this->assertSame(['part' => 1, 'prep_seconds' => 0, 'response_seconds' => 60, 'max_duration_ms' => 70000], $part1['timing']);

        $cue = $parts[1]['items'][0]['group']['questions'][0];
        $this->assertSame(['who', 'what', 'how', 'why'], $cue['payload']['bullets']);
        $this->assertSame(['part' => 2, 'prep_seconds' => 60, 'response_seconds' => 120, 'max_duration_ms' => 130000], $cue['timing']);

        config(['exam.speaking.parts.3.response_seconds' => 45]);
        $this->assertSame(45, $this->actingAs($user)->getJson("/api/v1/attempts/$id")->json('data.content.sections.0.parts.2.items.0.group.questions.0.timing.response_seconds'));
        $this->assertArrayNotHasKey('answers', $cue);
    }

    public function test_upload_happy_path_assembles_the_segments_in_order(): void
    {
        [$user, $id] = $this->started();
        $created = $this->createTake($user, $id, 1)->assertCreated();
        $this->assertSame('RECORDING', $created->json('data.status'));
        $this->assertSame(1, $created->json('data.take_no'));
        $this->assertSame(262144, $created->json('data.upload.segment_max_bytes'));
        $this->assertSame(70000, $created->json('data.upload.max_duration_ms'));
        $this->assertNull($created->json('data.path'));

        $this->travel(2)->minutes(); // the open take no longer blocks a new one
        [$rec, $bytes] = $this->record($user, $id, 2);
        $model = SpeakingRecording::where('public_id', $rec)->firstOrFail();
        $this->assertSame(RecordingStatus::COMPLETE, $model->status);
        $this->assertSame(strlen($bytes), $model->size_bytes);
        $this->assertSame(hash('sha256', $bytes), $model->sha256);
        $this->assertSame($bytes, Storage::disk('recordings')->get($model->path));
        $this->assertSame([], Storage::disk('recordings')->allFiles(dirname($model->path).'/'.$rec), 'temporary segments are removed');
        $this->assertNotNull($this->attemptModel($id)->counted_at);

        $status = $this->actingAs($user)->getJson("/api/v1/recordings/$rec")->assertOk();
        $this->assertSame(3, $status->json('data.next_seq'));
        $this->assertSame([[0, 2]], $status->json('data.received_seqs'));
        $this->assertArrayNotHasKey('path', $status->json('data'));
        $this->assertArrayNotHasKey('disk', $status->json('data'));
        $this->assertStringNotContainsString($model->path, $status->getContent());

        $list = $this->actingAs($user)->getJson("/api/v1/attempts/$id/recordings")->assertOk();
        $this->assertCount(2, $list->json('data'));
        $this->assertSame(3, $list->json('meta.max_takes'));
    }

    public function test_create_take_is_idempotent_on_client_recording_id(): void
    {
        [$user, $id] = $this->started();
        $client = (string) Str::uuid();
        $first = $this->createTake($user, $id, 1, $client)->assertCreated();
        $again = $this->createTake($user, $id, 1, $client)->assertOk()->assertHeader('Idempotent-Replayed', 'true');
        $this->assertSame($first->json('data.id'), $again->json('data.id'));
        $this->assertSame(1, SpeakingRecording::count());
    }

    public function test_segment_retry_is_idempotent_and_a_different_body_conflicts(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $body = $this->audio();
        $this->putSeg($user, $rec, 0, $body, sha: hash('sha256', $body))->assertOk()->assertHeaderMissing('Idempotent-Replayed');
        $this->putSeg($user, $rec, 0, $body)->assertOk()->assertHeader('Idempotent-Replayed', 'true');
        $this->assertSame(1, SpeakingRecording::first()->segments()->count());

        $res = $this->putSeg($user, $rec, 0, $this->audio(1000, 'z'))->assertStatus(409);
        $this->assertSame('segment_conflict', $res->json('reason'));
    }

    public function test_out_of_order_and_duplicate_segments_resume_from_next_seq(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 2, 'two')->assertOk(); // seq 2 first: only seq 0 carries the container header
        $this->putSeg($user, $rec, 0, $this->audio())->assertOk();
        $this->putSeg($user, $rec, 0, $this->audio())->assertOk()->assertHeader('Idempotent-Replayed', 'true');
        $status = $this->actingAs($user)->getJson("/api/v1/recordings/$rec")->assertOk();
        $this->assertSame([[0, 0], [2, 2]], $status->json('data.received_seqs'));
        $this->assertSame(1, $status->json('data.next_seq'));
        $this->assertSame('UPLOADING', $status->json('data.status'));

        $this->putSeg($user, $rec, 1, 'one')->assertOk();
        $this->assertSame(3, $this->actingAs($user)->getJson("/api/v1/recordings/$rec")->json('data.next_seq'));
        $this->finalize($user, $rec, ['segment_count' => 3, 'total_bytes' => 1004 + 6, 'duration_ms' => 5000])->assertOk();
        $this->assertSame($this->audio().'one'.'two', Storage::disk('recordings')->get(SpeakingRecording::first()->path));
    }

    public function test_invalid_mime_signature_size_and_checksum_are_rejected(): void
    {
        [$user, $id] = $this->started();
        $this->createTake($user, $id, 1, mime: 'text/plain')->assertStatus(422)->assertJsonValidationErrors('mime_type');
        $this->createTake($user, $id, 1, mime: 'audio/mpeg')->assertStatus(422);
        $this->actingAs($user)->postJson("/api/v1/attempts/$id/recordings", [
            'question_id' => str_repeat('A', 26), 'client_recording_id' => (string) Str::uuid(), 'mime_type' => self::MIME,
        ])->assertStatus(422)->assertJsonValidationErrors('question_id');

        $rec = $this->take($user, $id);
        $this->assertSame('unsupported_media_type', $this->putSeg($user, $rec, 0, $this->audio(), 'text/plain')->assertStatus(415)->json('reason'));
        $this->assertSame('unsupported_media_type', $this->putSeg($user, $rec, 0, $this->audio(), 'audio/ogg')->assertStatus(415)->json('reason'));
        $this->assertSame('invalid_audio', $this->putSeg($user, $rec, 0, 'GIF89a-not-audio-bytes')->assertStatus(415)->json('reason'));
        $this->assertSame('checksum_mismatch', $this->putSeg($user, $rec, 0, $this->audio(), sha: str_repeat('0', 64))->assertStatus(422)->json('reason'));
        $this->assertSame('segment_empty', $this->putSeg($user, $rec, 0, '')->assertStatus(422)->json('reason'));
        $this->assertSame('segment_out_of_range', $this->putSeg($user, $rec, 150, 'x')->assertStatus(422)->json('reason'));

        config(['exam.recordings.segment_max_bytes' => 100]);
        $this->assertSame('segment_too_large', $this->putSeg($user, $rec, 0, $this->audio(500))->assertStatus(413)->json('reason'));
        config(['exam.recordings.segment_max_bytes' => 262144, 'exam.recordings.max_total_bytes' => 1500]);
        $this->putSeg($user, $rec, 0, $this->audio(1000))->assertOk();
        $this->assertSame('recording_too_large', $this->putSeg($user, $rec, 1, str_repeat('b', 600))->assertStatus(413)->json('reason'));
        $this->assertSame(0, SpeakingRecording::first()->segments()->where('seq', 1)->count());
    }

    public function test_magic_bytes_decide_the_container_for_ogg_and_mp4(): void
    {
        [$user, $id] = $this->started();
        $ogg = $this->actingAs($user)->postJson("/api/v1/attempts/$id/recordings", [
            'question_id' => $this->sq[1]->public_id, 'client_recording_id' => (string) Str::uuid(), 'mime_type' => 'audio/ogg;codecs=opus',
        ])->assertCreated()->json('data.id');
        $this->putSeg($user, $ogg, 0, 'OggS'.str_repeat('x', 50), 'audio/ogg;codecs=opus')->assertOk();
        $this->actingAs($user)->deleteJson("/api/v1/recordings/$ogg")->assertNoContent();

        $mp4 = $this->take($user, $id, 2);
        $this->putSeg($user, $mp4, 0, $this->audio(), 'audio/webm')->assertOk(); // webm take with webm bytes
        $mp4b = $this->actingAs($user)->postJson("/api/v1/attempts/$id/recordings", [
            'question_id' => $this->sq[3]->public_id, 'client_recording_id' => (string) Str::uuid(), 'mime_type' => 'audio/mp4',
        ]);
        $this->assertSame(409, $mp4b->getStatusCode(), 'one open recording per attempt');
        $this->assertSame('recording_in_progress', $mp4b->json('reason'));
    }

    public function test_finalize_reports_missing_segments_and_rejects_bad_totals(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 0, $this->audio(100))->assertOk();
        $this->putSeg($user, $rec, 3, 'xxxx')->assertOk();

        $res = $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 110, 'duration_ms' => 5000])->assertStatus(409);
        $this->assertSame('segments_missing', $res->json('reason'));
        $this->assertSame([1, 2], $res->json('missing'));
        $this->assertSame(RecordingStatus::UPLOADING, SpeakingRecording::first()->status);

        $this->putSeg($user, $rec, 1, 'a')->assertOk();
        $this->putSeg($user, $rec, 2, 'b')->assertOk();
        $this->assertSame('size_mismatch', $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 5, 'duration_ms' => 5000])->assertStatus(422)->json('reason'));
        $this->assertSame('segment_count_mismatch', $this->finalize($user, $rec, ['segment_count' => 3, 'total_bytes' => 110, 'duration_ms' => 5000])->assertStatus(422)->json('reason'));
        $this->assertSame('duration_exceeded', $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 110, 'duration_ms' => 90000])->assertStatus(422)->json('reason'));
        $this->assertSame('checksum_mismatch', $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 110, 'duration_ms' => 5000, 'sha256' => str_repeat('a', 64)])->assertStatus(422)->json('reason'));
        $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 110, 'duration_ms' => 5000, 'sha256' => hash('sha256', $this->audio(100).'abxxxx')])->assertOk();
        $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 110, 'duration_ms' => 5000])->assertOk()->assertHeader('Idempotent-Replayed', 'true');
    }

    public function test_finalize_after_the_window_closed_keeps_the_partial_take_as_interrupted(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 0, $this->audio(100))->assertOk();
        $this->putSeg($user, $rec, 1, 'tail')->assertOk();
        $this->submitAttempt($user, $id)->assertOk();

        $this->putSeg($user, $rec, 2, 'more')->assertOk(); // within the upload grace after the lock
        $this->travel(11)->minutes();
        $this->assertSame('upload_window_closed', $this->putSeg($user, $rec, 3, 'late')->assertStatus(409)->json('reason'));
        $res = $this->finalize($user, $rec, ['segment_count' => 4, 'total_bytes' => 112, 'duration_ms' => 5000])->assertOk();
        $this->assertSame('INTERRUPTED', $res->json('data.status'));

        $model = SpeakingRecording::first();
        $this->assertSame($this->audio(100).'tailmore', Storage::disk('recordings')->get($model->path), 'the contiguous prefix stays playable');
    }

    public function test_authorization_other_user_guest_and_non_admin(): void
    {
        [$owner, $id] = $this->started();
        [$rec] = $this->record($owner, $id);
        $other = $this->student();

        $this->actingAs($other)->getJson("/api/v1/recordings/$rec")->assertNotFound();
        $this->actingAs($other)->getJson("/api/v1/attempts/$id/recordings")->assertNotFound();
        $this->createTake($other, $id, 2)->assertNotFound();
        $this->putSeg($other, $rec, 0, $this->audio())->assertNotFound();
        $this->finalize($other, $rec, ['segment_count' => 3, 'total_bytes' => 1500, 'duration_ms' => 1000])->assertNotFound();
        $this->actingAs($other)->getJson("/api/v1/recordings/$rec/playback")->assertNotFound();
        $this->actingAs($other)->deleteJson("/api/v1/recordings/$rec")->assertNotFound();
        $this->actingAs($other)->deleteJson("/api/v1/recordings/$rec/audio")->assertNotFound();

        foreach ([['getJson', '/api/v1/admin/speaking/queue'], ['getJson', "/api/v1/admin/recordings/$rec/playback"], ['deleteJson', "/api/v1/admin/recordings/$rec"]] as [$verb, $uri]) {
            $this->actingAs($owner)->{$verb}($uri)->assertForbidden();
        }
        $this->actingAs($owner)->postJson('/api/v1/admin/speaking/submissions/'.str_repeat('A', 26).'/score', [])->assertForbidden();
    }

    public function test_guests_get_401(): void
    {
        [$owner, $id] = $this->started();
        [$rec] = $this->record($owner, $id);

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/recordings/$rec")->assertUnauthorized();
        $this->postJson("/api/v1/attempts/$id/recordings", [])->assertUnauthorized();
        $this->assertSame(401, $this->putSeg(null, $rec, 0, 'x')->getStatusCode());
        $this->getJson("/api/v1/recordings/$rec/playback")->assertUnauthorized();
        $this->getJson('/api/v1/admin/speaking/queue')->assertUnauthorized();
    }

    public function test_playback_url_is_owner_only_expires_and_supports_range(): void
    {
        [$user, $id] = $this->started();
        [$rec, $bytes] = $this->record($user, $id);

        $grant = $this->actingAs($user)->getJson("/api/v1/recordings/$rec/playback")->assertOk();
        $url = $grant->json('data.url');
        $this->assertStringStartsWith("/api/v1/recordings/$rec/stream?", $url);
        $this->assertSame('audio/webm', $grant->json('data.mime_type'));
        $this->assertStringNotContainsString(SpeakingRecording::first()->path, $grant->getContent());

        $this->app['auth']->forgetGuards();
        $full = $this->get($url)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('no-store', (string) $full->headers->get('Cache-Control'));
        $range = $this->get($url, ['Range' => 'bytes=0-9'])->assertStatus(206);
        $this->assertSame('bytes 0-9/'.strlen($bytes), $range->headers->get('Content-Range'));

        $this->get(preg_replace('/signature=[^&]+/', 'signature=bad', $url))->assertForbidden();
        $this->get("/api/v1/recordings/$rec/stream")->assertForbidden(); // unsigned

        $this->travel(2)->minutes(); // TTL is 90 s
        $this->get($url)->assertForbidden();
    }

    public function test_playback_can_be_disabled_per_mode_and_needs_a_complete_take(): void
    {
        [$user, $id] = $this->started();
        $open = $this->take($user, $id);
        $this->assertSame('recording_not_ready', $this->actingAs($user)->getJson("/api/v1/recordings/$open/playback")->assertStatus(409)->json('reason'));

        config(['exam.speaking.modes.SKILL_TEST.playback_allowed' => false]);
        $this->assertSame('playback_not_allowed', $this->actingAs($user)->getJson("/api/v1/recordings/$open/playback")->assertForbidden()->json('reason'));
    }

    public function test_deleted_audio_cannot_be_streamed_even_with_a_valid_url(): void
    {
        [$user, $id] = $this->started();
        [$rec] = $this->record($user, $id);
        $url = $this->actingAs($user)->getJson("/api/v1/recordings/$rec/playback")->json('data.url');
        $this->submitAttempt($user, $id)->assertOk();
        $this->actingAs($user)->deleteJson("/api/v1/recordings/$rec/audio")->assertNoContent();
        $this->app['auth']->forgetGuards();
        $this->get($url)->assertNotFound();
    }

    public function test_submit_locks_recordings_and_opens_a_pending_examiner_record(): void
    {
        [$user, $id] = $this->started();
        [$rec] = $this->record($user, $id, 1);
        $open = $this->take($user, $id, 2);
        $this->putSeg($user, $open, 0, $this->audio())->assertOk();

        $result = $this->submitAttempt($user, $id)->assertOk();
        $this->assertSame('PARTIAL', $result->json('data.attempt.status') === 'SUBMITTED' ? $this->attemptModel($id)->result_status->value : null);
        $this->assertNull($result->json('data.score'), 'Speaking skill score is N/A');

        $locked = SpeakingRecording::where('public_id', $rec)->firstOrFail();
        $this->assertNotNull($locked->locked_at);
        $this->assertTrue($locked->retain_until->equalTo($locked->locked_at->copy()->addMonths(12)));
        $this->assertSame(2, ScoringRecord::where('skill', Skill::SPEAKING->value)->where('status', ScoringStatus::PENDING->value)->where('source', ScoringSource::EXAMINER->value)->count());
        $this->assertSame(0, ScoringRecord::where('source', ScoringSource::AUTO->value)->count());

        // Immutable once locked: no discard, no new take, no overwrite of a finished take.
        $this->assertSame('recording_locked', $this->actingAs($user)->deleteJson("/api/v1/recordings/$rec")->assertStatus(409)->json('reason'));
        $this->assertSame('attempt_closed', $this->createTake($user, $id, 3)->assertStatus(409)->json('reason'));
        $this->assertSame('recording_closed', $this->putSeg($user, $rec, 0, $this->audio())->assertStatus(409)->json('reason'));
        $this->putSeg($user, $open, 1, 'tail')->assertOk(); // an open take may finish within the grace

        $speaking = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk()->json('data.speaking');
        $this->assertCount(2, $speaking);
        $this->assertSame(['PENDING', 1, false], [$speaking[0]['status'], $speaking[0]['part'], $speaking[0]['incomplete']]);
        $this->assertTrue($speaking[1]['incomplete']);
        $this->assertNull($speaking[0]['estimate']);
    }

    public function test_expiry_locks_recordings(): void
    {
        [$user, $id] = $this->started();
        [$rec] = $this->record($user, $id);
        $this->travel(15)->minutes(); // 14-minute Speaking timer + grace

        $this->actingAs($user)->getJson("/api/v1/recordings/$rec")->assertOk()->assertJsonPath('data.locked', true);
        $this->assertSame('EXPIRED', $this->attemptModel($id)->status->value);
        $this->assertNotNull(SpeakingRecording::first()->retain_until);
        $this->assertSame('attempt_expired', $this->createTake($user, $id, 2)->assertStatus(409)->json('reason'));
    }

    public function test_take_limits_one_open_take_and_discard_rules(): void
    {
        [$user, $id] = $this->started();
        $a = $this->take($user, $id);
        $this->assertSame('recording_in_progress', $this->createTake($user, $id, 2)->assertStatus(409)->json('reason'));

        $this->travel(2)->minutes(); // the abandoned open take stops blocking after the idle window
        $b = $this->take($user, $id);
        $this->assertSame('INTERRUPTED', SpeakingRecording::where('public_id', $a)->first()->status->value);
        $this->assertSame(2, SpeakingRecording::where('public_id', $b)->first()->take_no);

        $this->actingAs($user)->deleteJson("/api/v1/recordings/$b")->assertNoContent();
        $this->actingAs($user)->deleteJson("/api/v1/recordings/$b")->assertNoContent(); // idempotent
        $this->assertSame(RecordingStatus::DISCARDED, SpeakingRecording::where('public_id', $b)->first()->status);
        $this->take($user, $id); // take 3
        $this->actingAs($user)->deleteJson("/api/v1/recordings/$a")->assertNoContent();
        $this->travel(2)->minutes();
        $this->assertSame('take_limit_reached', $this->createTake($user, $id, 1)->assertStatus(409)->json('reason'));

        config(['exam.speaking.modes.SKILL_TEST.max_takes' => 1]);
        $this->assertSame('discard_not_allowed', $this->actingAs($user)->deleteJson('/api/v1/recordings/'.SpeakingRecording::latest('id')->first()->public_id)->assertStatus(409)->json('reason'));
    }

    public function test_forward_only_navigation_enforces_question_order(): void
    {
        [$user, $id] = $this->started();
        $attempt = $this->attemptModel($id);
        $attempt->update(['config_snapshot' => array_replace_recursive($attempt->config_snapshot, ['navigation' => ['order' => 'forward_only']])]);

        $this->assertSame('out_of_order', $this->createTake($user, $id, 2)->assertStatus(409)->json('reason'));
        $this->record($user, $id, 1);
        $this->take($user, $id, 2);
    }

    public function test_speaking_questions_take_no_text_answers(): void
    {
        [$user, $id] = $this->started();
        $this->putAnswers($user, $id, [['question_id' => $this->sq[1]->public_id, 'client_seq' => 1, 'value' => 'typed answer']])->assertStatus(422);
    }

    public function test_user_requested_deletion_is_audited_and_keeps_metadata(): void
    {
        [$user, $id] = $this->started();
        [$rec] = $this->record($user, $id);
        $this->assertSame('recording_not_locked', $this->actingAs($user)->deleteJson("/api/v1/recordings/$rec/audio")->assertStatus(409)->json('reason'));

        $this->submitAttempt($user, $id)->assertOk();
        $path = SpeakingRecording::first()->path;
        $this->actingAs($user)->deleteJson("/api/v1/recordings/$rec/audio")->assertNoContent();
        $this->actingAs($user)->deleteJson("/api/v1/recordings/$rec/audio")->assertNoContent();

        $model = SpeakingRecording::first();
        $this->assertSame([RecordingStatus::DELETED, RecordingDeleteReason::USER, null], [$model->status, $model->deleted_reason, $model->path]);
        $this->assertSame(30000, $model->duration_ms);
        Storage::disk('recordings')->assertMissing($path);
        $this->assertSame(1, AuditLog::where('action', 'recording.deleted_by_user')->where('actor_id', $user->id)->count());
    }

    public function test_retention_purge_removes_audio_but_keeps_metadata(): void
    {
        [$user, $id] = $this->started();
        [$rec] = $this->record($user, $id, 1);
        $other = $this->take($user, $id, 2);
        $this->putSeg($user, $other, 0, $this->audio())->assertOk();
        $this->submitAttempt($user, $id)->assertOk();
        $paths = [SpeakingRecording::where('public_id', $rec)->first()->path];

        $this->artisan('recordings:purge')->assertSuccessful();
        $this->assertSame(0, SpeakingRecording::whereNotNull('deleted_at')->count(), 'nothing is due yet');

        $this->travel(13)->months();
        $this->artisan('recordings:purge')->expectsOutputToContain('Purged recordings: 2.')->assertSuccessful();
        $this->artisan('recordings:purge')->expectsOutputToContain('Purged recordings: 0.')->assertSuccessful();

        foreach (SpeakingRecording::all() as $r) {
            $this->assertSame([RecordingStatus::DELETED, RecordingDeleteReason::RETENTION, null], [$r->status, $r->deleted_reason, $r->path]);
            $this->assertNotNull($r->duration_ms === null ? 1 : $r->duration_ms);
        }
        Storage::disk('recordings')->assertMissing($paths[0]);
        $this->assertSame([], Storage::disk('recordings')->allFiles());
    }

    public function test_sweep_interrupts_stale_uploads_and_removes_orphan_segments(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 0, $this->audio(100))->assertOk();
        $this->putSeg($user, $rec, 1, 'tail')->assertOk();
        $this->artisan('recordings:sweep')->expectsOutputToContain('Interrupted: 0.')->assertSuccessful();

        $this->travel(25)->hours();
        $this->artisan('recordings:sweep')->expectsOutputToContain('Interrupted: 1.')->assertSuccessful();
        $model = SpeakingRecording::first();
        $this->assertSame(RecordingStatus::INTERRUPTED, $model->status);
        $this->assertSame($this->audio(100).'tail', Storage::disk('recordings')->get($model->path));
        $segmentPaths = $model->segments->pluck('path')->all();
        $this->assertNotContains(null, $segmentPaths);

        $this->travel(25)->hours();
        $this->artisan('recordings:sweep')->expectsOutputToContain('Orphan segments removed: 2.')->assertSuccessful();
        foreach ($segmentPaths as $p) {
            Storage::disk('recordings')->assertMissing($p);
        }
        Storage::disk('recordings')->assertExists($model->path);
    }

    public function test_sweep_locks_takes_of_abandoned_attempts(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 0, $this->audio())->assertOk();
        $this->attemptModel($id)->update(['status' => 'ABANDONED']);

        $this->artisan('recordings:sweep')->assertSuccessful();
        $model = SpeakingRecording::first();
        $this->assertNotNull($model->locked_at);
        $this->assertNotNull($model->retain_until);
    }

    public function test_admin_listens_scores_and_every_access_is_audited(): void
    {
        [$user, $id] = $this->started();
        [$rec] = $this->record($user, $id, 3);
        $this->submitAttempt($user, $id)->assertOk();
        $admin = $this->admin();

        $queue = $this->actingAs($admin)->getJson('/api/v1/admin/speaking/queue')->assertOk();
        $this->assertCount(1, $queue->json('data'));
        $item = $queue->json('data.0');
        $this->assertSame([2, 'COMPLETE', 'PENDING'], [$item['part'], $item['recording_status'], $item['status']]);
        $this->assertSame([], $this->actingAs($admin)->getJson('/api/v1/admin/speaking/queue?filter=failed')->json('data'));
        $this->actingAs($admin)->getJson('/api/v1/admin/speaking/queue?filter=nope')->assertStatus(422);

        $open = $this->actingAs($admin)->getJson('/api/v1/admin/speaking/submissions/'.$item['id'])->assertOk();
        $this->assertSame($rec, $open->json('data.recording.id'));
        $this->assertTrue($open->json('data.recording.can_play'));
        $this->assertSame(['who', 'what', 'how', 'why'], $open->json('data.task.bullets'));
        $this->assertStringNotContainsString(SpeakingRecording::first()->path, $open->getContent());

        $grant = $this->actingAs($admin)->getJson("/api/v1/admin/recordings/$rec/playback")->assertOk();
        $this->assertSame(1, AuditLog::where('action', 'recording.accessed')->where('actor_id', $admin->id)->count());
        $this->actingAs($admin)->getJson("/api/v1/admin/recordings/$rec/playback")->assertOk();
        $this->assertSame(2, AuditLog::where('action', 'recording.accessed')->count());
        $this->get($grant->json('data.url'))->assertOk();

        $criteria = ['fluency_coherence' => 6.5, 'lexical_resource' => 6.0, 'grammatical_range' => 6.0, 'pronunciation' => 7.0];
        $this->actingAs($admin)->postJson('/api/v1/admin/speaking/submissions/'.$item['id'].'/score', ['criteria' => ['pronunciation' => 10] + $criteria])->assertStatus(422);
        $this->actingAs($admin)->postJson('/api/v1/admin/speaking/submissions/'.$item['id'].'/score', ['criteria' => ['fluency_coherence' => 6.3] + $criteria])->assertStatus(422);
        $this->actingAs($admin)->postJson('/api/v1/admin/speaking/submissions/'.$item['id'].'/score', ['criteria' => ['task_response' => 6] + $criteria])->assertStatus(422);
        $scored = $this->actingAs($admin)->postJson('/api/v1/admin/speaking/submissions/'.$item['id'].'/score', ['criteria' => $criteria, 'comment' => '<b>Good</b> pace'])->assertCreated();
        $this->assertSame(6.5, $scored->json('data.band')); // mean 6.375 -> 6.5
        $this->assertSame('VERIFIED', $scored->json('data.status'));
        $this->assertSame(1, AuditLog::where('action', 'speaking.verified')->count());

        $this->assertSame(ResultStatus::COMPLETE, $this->attemptModel($id)->result_status);
        $this->assertSame(1, ScoringRecord::where('skill', 'SPEAKING')->where('status', 'SUPERSEDED')->count());
        $this->assertSame([], $this->actingAs($admin)->getJson('/api/v1/admin/speaking/queue')->json('data'));
        $this->assertCount(1, $this->actingAs($admin)->getJson('/api/v1/admin/speaking/queue?filter=verified')->json('data'));

        $verified = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->json('data.speaking.0');
        $this->assertSame('VERIFIED', $verified['status']);
        $this->assertSame(6.5, $verified['verified']['band']);
        $this->assertSame('Good pace', $verified['verified']['comment']);
    }

    public function test_upload_failures_are_listed_and_admin_purge_is_audited(): void
    {
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 0, $this->audio())->assertOk();
        $this->submitAttempt($user, $id)->assertOk();
        $this->travel(11)->minutes();
        $this->artisan('recordings:sweep')->assertSuccessful();
        $admin = $this->admin();

        $failed = $this->actingAs($admin)->getJson('/api/v1/admin/speaking/queue?filter=failed')->assertOk();
        $this->assertCount(1, $failed->json('data'));
        $this->assertSame('INTERRUPTED', $failed->json('data.0.recording_status'));

        $path = SpeakingRecording::first()->path;
        $this->actingAs($admin)->deleteJson("/api/v1/admin/recordings/$rec")->assertOk()->assertJsonPath('data.status', 'DELETED');
        $this->actingAs($admin)->deleteJson("/api/v1/admin/recordings/$rec")->assertOk();
        Storage::disk('recordings')->assertMissing($path);
        $this->assertSame(RecordingDeleteReason::ADMIN, SpeakingRecording::first()->deleted_reason);
        $this->assertSame(1, AuditLog::where('action', 'recording.purged')->where('actor_id', $admin->id)->count());
        $this->actingAs($admin)->getJson("/api/v1/admin/recordings/$rec/playback")->assertStatus(409);
    }

    public function test_no_audio_or_paths_are_logged_on_failures(): void
    {
        $handler = new TestHandler;
        Log::getLogger()->pushHandler($handler);
        [$user, $id] = $this->started();
        $rec = $this->take($user, $id);
        $this->putSeg($user, $rec, 0, $this->audio(100, 'S'))->assertOk();
        $this->putSeg($user, $rec, 1, 'SECRETAUDIO')->assertOk();
        $model = SpeakingRecording::first();
        Storage::disk('recordings')->delete($model->segments->last()->path); // the stored segment vanishes

        $this->finalize($user, $rec, ['segment_count' => 2, 'total_bytes' => 115, 'duration_ms' => 5000])->assertStatus(503);
        $this->assertSame(RecordingStatus::FAILED, $model->fresh()->status);
        $this->assertSame('assembly_failed', $model->fresh()->failure_code);

        $this->assertNotEmpty($handler->getRecords());
        foreach ($handler->getRecords() as $log) {
            $text = $log['message'].json_encode($log['context']);
            $this->assertStringNotContainsString('SECRETAUDIO', $text);
            $this->assertStringNotContainsString('SSSS', $text);
            $this->assertStringNotContainsString($model->path ?? 'no-path', $text);
        }
    }

    public function test_segment_size_is_capped_to_the_php_limits(): void
    {
        $service = app(RecordingService::class);
        config(['exam.recordings.segment_max_bytes' => PHP_INT_MAX]);
        $php = min((int) ini_get('upload_max_filesize'), (int) ini_get('post_max_size'));
        $this->assertGreaterThan(0, $service->segmentMaxBytes());
        $this->assertLessThanOrEqual(max($php, 1) * 1024 * 1024 * 1024, $service->segmentMaxBytes());
    }
}
