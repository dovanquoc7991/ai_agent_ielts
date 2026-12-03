<?php

namespace Tests\Feature\QuestionBank;

use App\Models\AuditLog;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Services\QuestionBank\MediaAssetService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class MediaApiTest extends QuestionBankTestCase
{
    private const URL = self::BASE.'/media';

    private function upload(UploadedFile $file, string $kind = 'AUDIO', array $extra = [])
    {
        return $this->postJson(self::URL, ['kind' => $kind, 'file' => $file] + $extra);
    }

    public function test_audio_upload_is_stored_on_the_private_disk_under_a_generated_name(): void
    {
        $res = $this->upload($this->audioUpload('../../evil name.mp3'), 'AUDIO', [
            'source' => 'Recorded by the team', 'confirm_original' => true, 'duration_ms' => 61000, 'alt_text' => ['en' => 'Section 1'],
        ])->assertCreated();

        $asset = MediaAsset::query()->where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertSame('local', $asset->disk);
        $this->assertSame('audio/mpeg', $asset->mime_type);
        $this->assertMatchesRegularExpression('#^exam-media/audio/\d{4}/\d{2}/[a-z0-9]{40}\.mp3$#', $asset->path);
        $this->assertStringNotContainsString('evil', $asset->path);
        $this->assertSame('evil name.mp3', $asset->original_name);
        $this->assertSame(strlen($this->mp3()), $asset->size_bytes);
        $this->assertSame(hash('sha256', $this->mp3()), $asset->sha256);
        $this->assertSame(61000, $asset->duration_ms); // advisory, admin-provided: the server cannot measure audio without ffmpeg
        $this->assertSame('READY', $asset->status->value);
        $this->assertSame($this->admin->id, $asset->uploaded_by);
        $this->assertSame($this->admin->id, $asset->original_content_confirmed_by);
        $this->assertSame('Recorded by the team', $asset->source);

        Storage::disk('local')->assertExists($asset->path);
        Storage::disk('public')->assertMissing($asset->path);
        $this->assertArrayNotHasKey('path', $res->json('data'));
        $this->assertArrayNotHasKey('disk', $res->json('data'));

        $log = $this->audit('media.uploaded', $asset->id);
        $this->assertSame('MediaAsset', $log->subject_type);
        $this->assertSame($asset->public_id, $log->after['public_id']);
    }

    public function test_duration_stays_null_when_not_provided(): void
    {
        $this->upload($this->audioUpload())->assertCreated()->assertJsonPath('data.duration_ms', null);
    }

    public function test_m4a_and_images_are_accepted_and_images_are_measured(): void
    {
        $m4a = "\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00M4A mp42isom\x00\x00\x00\x00".str_repeat("\x00", 200);
        $this->upload(UploadedFile::fake()->createWithContent('a.m4a', $m4a))->assertCreated()->assertJsonPath('data.mime_type', 'audio/mp4');

        $res = $this->upload(UploadedFile::fake()->createWithContent('plan.png', $this->png(64, 48)), 'DIAGRAM')->assertCreated();
        $res->assertJsonPath('data.mime_type', 'image/png')->assertJsonPath('data.width', 64)->assertJsonPath('data.height', 48);
        $asset = MediaAsset::where('public_id', $res->json('data.id'))->firstOrFail();
        $this->assertStringStartsWith('exam-media/diagram/', $asset->path);
        Storage::disk('local')->assertExists($asset->path);
    }

    public function test_invalid_types_are_rejected_by_content_not_by_name(): void
    {
        $this->upload(UploadedFile::fake()->createWithContent('fake.mp3', 'this is plain text'))->assertStatus(422)->assertJsonValidationErrors('file');
        $this->upload(UploadedFile::fake()->createWithContent('run.exe', "MZ\x90\x00".str_repeat("\x00", 100)))->assertStatus(422)->assertJsonValidationErrors('file');
        $this->upload(UploadedFile::fake()->createWithContent('a.mp3', '<?php echo 1;'))->assertStatus(422)->assertJsonValidationErrors('file');
        // wrong kind for the content
        $this->upload($this->audioUpload(), 'IMAGE')->assertStatus(422)->assertJsonValidationErrors('file');
        $this->upload(UploadedFile::fake()->createWithContent('x.png', $this->png()), 'AUDIO')->assertStatus(422)->assertJsonValidationErrors('file');
        // SVG can carry script
        $svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
        $this->upload(UploadedFile::fake()->createWithContent('x.svg', $svg), 'IMAGE')->assertStatus(422)->assertJsonValidationErrors('file');
        // too small to be a usable image
        $this->upload(UploadedFile::fake()->createWithContent('t.png', $this->png(4, 4)), 'IMAGE')->assertStatus(422)->assertJsonValidationErrors('file');

        $this->postJson(self::URL, ['kind' => 'AUDIO'])->assertStatus(422)->assertJsonValidationErrors('file');
        $this->postJson(self::URL, ['kind' => 'VIDEO', 'file' => $this->audioUpload()])->assertStatus(422)->assertJsonValidationErrors('kind');

        $this->assertSame(0, MediaAsset::count());
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_oversized_files_are_rejected_with_the_configured_limit(): void
    {
        config(['exam.media_max_audio_kb' => 2]);
        $this->upload(UploadedFile::fake()->createWithContent('big.mp3', $this->mp3(8)))->assertStatus(422)->assertJsonValidationErrors('file');

        config(['exam.media_max_audio_kb' => 20]);
        $this->upload($this->audioUpload())->assertCreated();

        config(['exam.media_max_image_kb' => 0]);
        $this->upload(UploadedFile::fake()->createWithContent('p.png', $this->png(300, 300)), 'IMAGE')->assertStatus(422)->assertJsonValidationErrors('file');
    }

    public function test_media_is_never_publicly_reachable_and_the_public_disk_is_refused(): void
    {
        $asset = MediaAsset::query()->where('public_id', $this->upload($this->audioUpload())->json('data.id'))->firstOrFail();

        // Not under the public storage link, and the framework file route refuses unsigned access to a private disk.
        $this->assertFalse(Storage::disk('public')->exists($asset->path));
        $res = $this->get('/storage/'.$asset->path);
        $this->assertNotSame(200, $res->getStatusCode());

        config(['exam.media_disk' => 'public']);
        $this->expectException(\LogicException::class);
        MediaAssetService::disk();
    }

    public function test_admin_streaming_has_security_headers_and_supports_range(): void
    {
        $asset = MediaAsset::query()->where('public_id', $this->upload($this->audioUpload())->json('data.id'))->firstOrFail();
        $url = self::URL."/{$asset->public_id}/file";

        $res = $this->get($url)->assertOk();
        $this->assertSame('audio/mpeg', $res->headers->get('Content-Type'));
        $this->assertSame('nosniff', $res->headers->get('X-Content-Type-Options'));
        $this->assertStringContainsString('no-store', $res->headers->get('Cache-Control'));
        $this->assertSame('bytes', $res->headers->get('Accept-Ranges'));
        $this->assertSame($this->mp3(), file_get_contents($res->baseResponse->getFile()->getPathname()));

        $range = $this->get($url, ['Range' => 'bytes=0-9'])->assertStatus(206);
        $this->assertSame('bytes 0-9/'.strlen($this->mp3()), $range->headers->get('Content-Range'));

    }

    public function test_missing_file_on_disk_is_a_404_not_a_500(): void
    {
        $asset = MediaAsset::factory()->create();
        $this->get(self::URL."/{$asset->public_id}/file")->assertNotFound();
    }

    public function test_delete_removes_the_file_and_is_refused_while_referenced(): void
    {
        $asset = MediaAsset::query()->where('public_id', $this->upload($this->audioUpload())->json('data.id'))->firstOrFail();
        Passage::factory()->create(['skill' => 'LISTENING', 'audio_asset_id' => $asset->id, 'body' => null, 'title' => 'S1']);
        $this->deleteJson(self::URL."/{$asset->public_id}")->assertStatus(409)->assertJsonPath('reason', 'media_in_use');
        Storage::disk('local')->assertExists($asset->path);

        $image = MediaAsset::query()->where('public_id', $this->upload(UploadedFile::fake()->createWithContent('p.png', $this->png()), 'DIAGRAM')->json('data.id'))->firstOrFail();
        $group = $this->readyGroup(['payload' => ['schema_version' => 1, 'image_asset_id' => $image->public_id, 'max_words' => 2]]);
        $this->deleteJson(self::URL."/{$image->public_id}")->assertStatus(409)->assertJsonPath('reason', 'media_in_use');

        $group->delete();
        $this->deleteJson(self::URL."/{$image->public_id}")->assertNoContent();
        Storage::disk('local')->assertMissing($image->path);
        $this->assertModelMissing($image);
        $this->assertSame('media.deleted', AuditLog::query()->where('subject_id', $image->id)->where('subject_type', 'MediaAsset')->latest('id')->value('action'));
    }

    public function test_metadata_update_records_the_origin_confirmation_but_never_changes_the_file(): void
    {
        $asset = MediaAsset::query()->where('public_id', $this->upload($this->audioUpload())->json('data.id'))->firstOrFail();
        $this->assertNull($asset->original_content_confirmed_at);
        $hash = $asset->sha256;

        $this->patchJson(self::URL."/{$asset->public_id}", ['source' => 'Own recording', 'confirm_original' => true, 'alt_text' => ['en' => 'Intro', 'vi' => 'Gioi thieu']])
            ->assertOk()->assertJsonPath('data.source', 'Own recording')->assertJsonPath('data.alt_text.vi', 'Gioi thieu');
        $fresh = $asset->fresh();
        $this->assertNotNull($fresh->original_content_confirmed_at);
        $this->assertSame($this->admin->id, $fresh->original_content_confirmed_by);
        $this->assertSame($hash, $fresh->sha256);
        $this->assertSame($asset->path, $fresh->path);
        $this->assertNotNull($this->audit('media.updated', $asset->id));

        $this->patchJson(self::URL."/{$asset->public_id}", ['path' => 'x', 'kind' => 'IMAGE', 'sha256' => 'x'])->assertOk();
        $this->assertSame($asset->path, $asset->fresh()->path);
        $this->assertSame('AUDIO', $asset->fresh()->kind->value);
    }

    public function test_list_filters(): void
    {
        MediaAsset::factory()->create(['original_name' => 'one.mp3']);
        MediaAsset::factory()->image()->create(['original_name' => 'plan.png', 'source' => 'Own drawing']);

        $this->assertCount(2, $this->getJson(self::URL)->assertOk()->json('data'));
        $this->assertSame('plan.png', $this->getJson(self::URL.'?kind=DIAGRAM')->json('data.0.original_name'));
        $this->assertSame('plan.png', $this->getJson(self::URL.'?q=drawing')->json('data.0.original_name'));
        $this->getJson(self::URL.'?kind=ZIP')->assertStatus(422);
    }

    public function test_uploads_are_throttled(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->upload($this->audioUpload())->assertCreated();
        }
        $this->upload($this->audioUpload())->assertStatus(429);
    }
}
