<?php

namespace Tests\Feature\QuestionBank;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/** ADR-018: exam set cover images on the public disk, random names, re-encoded PNG/JPEG only, audited. */
class ExamSetThumbnailTest extends QuestionBankTestCase
{
    private function url(string $publicId): string
    {
        return self::BASE."/exam-sets/$publicId/thumbnail";
    }

    private function upload(string $publicId, string $bytes, string $name = 'cover.png')
    {
        return $this->post($this->url($publicId), ['thumbnail' => UploadedFile::fake()->createWithContent($name, $bytes)], ['Accept' => 'application/json']);
    }

    public function test_admin_uploads_a_thumbnail_under_a_random_public_name_with_an_audit_row(): void
    {
        $set = $this->newSet();
        $res = $this->upload($set->public_id, $this->png(64, 64), '../../evil.png')->assertOk();

        $path = $set->fresh()->thumbnail_path;
        $this->assertMatchesRegularExpression('#^exam-thumbnails/'.$set->public_id.'-[a-f0-9]{32}\.png$#', $path);
        Storage::disk('public')->assertExists($path);
        $res->assertJsonPath('data.id', $set->public_id)->assertJsonPath('data.thumbnail_url', url('storage/'.$path));
        $this->assertStringStartsWith('http', $res->json('data.thumbnail_url'));
        $this->assertArrayHasKey('first_published_at', $res->json('data'));

        $log = $this->audit('exam_set.thumbnail_updated', $set->id);
        $this->assertSame($path, $log->after['thumbnail_path']);
        $this->assertNull($log->before['thumbnail_path']);
        $this->getJson(self::BASE."/exam-sets/{$set->public_id}")->assertJsonPath('data.thumbnail_url', url('storage/'.$path));
    }

    public function test_replacing_deletes_the_previous_file_and_remove_clears_it(): void
    {
        $set = $this->newSet();
        $this->upload($set->public_id, $this->png(64, 64))->assertOk();
        $first = $set->fresh()->thumbnail_path;
        $this->upload($set->public_id, $this->png(80, 80))->assertOk();
        $second = $set->fresh()->thumbnail_path;

        $this->assertNotSame($first, $second);
        Storage::disk('public')->assertMissing($first);
        Storage::disk('public')->assertExists($second);
        $this->assertSame($first, $this->audit('exam_set.thumbnail_updated', $set->id)->before['thumbnail_path']);

        $this->deleteJson($this->url($set->public_id))->assertOk()->assertJsonPath('data.thumbnail_url', null);
        $this->assertNull($set->fresh()->thumbnail_path);
        Storage::disk('public')->assertMissing($second);
        $this->assertSame($second, $this->audit('exam_set.thumbnail_removed', $set->id)->before['thumbnail_path']);

        // idempotent: removing again writes no second audit row
        $this->deleteJson($this->url($set->public_id))->assertOk();
        $this->assertSame(1, AuditLog::query()->where('action', 'exam_set.thumbnail_removed')->count());
    }

    public function test_a_foreign_path_is_never_deleted(): void
    {
        $set = $this->newSet();
        Storage::disk('public')->put('branding/logo-keep.png', 'x');
        $set->forceFill(['thumbnail_path' => 'branding/logo-keep.png'])->save();

        $this->upload($set->public_id, $this->png(64, 64))->assertOk();
        Storage::disk('public')->assertExists('branding/logo-keep.png');
        $this->deleteJson($this->url($set->public_id))->assertOk();
    }

    public function test_svg_gif_oversize_tiny_and_missing_files_are_rejected(): void
    {
        $set = $this->newSet();
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><script>alert(1)</script></svg>';
        $this->upload($set->public_id, $svg, 'cover.svg')->assertStatus(422)->assertJsonValidationErrors('thumbnail');
        $gif = "GIF89a\x40\x00\x40\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff,\x00\x00\x00\x00\x40\x00\x40\x00\x00\x02\x02D\x01\x00;";
        $this->upload($set->public_id, $gif, 'cover.gif')->assertStatus(422)->assertJsonValidationErrors('thumbnail');
        $this->upload($set->public_id, $this->png(16, 16))->assertStatus(422)->assertJsonValidationErrors('thumbnail');
        $big = UploadedFile::fake()->create('cover.png', 2049, 'image/png');
        $this->post($this->url($set->public_id), ['thumbnail' => $big], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonValidationErrors('thumbnail');
        $this->postJson($this->url($set->public_id), [])->assertStatus(422)->assertJsonValidationErrors('thumbnail');

        $this->assertNull($set->fresh()->thumbnail_path);
        $this->assertSame([], Storage::disk('public')->allFiles('exam-thumbnails'));
    }

    public function test_allowed_for_archived_sets_and_404_for_unknown_ids(): void
    {
        $set = $this->newSet();
        $this->postJson(self::BASE."/exam-sets/{$set->public_id}/archive")->assertOk();
        $this->upload($set->public_id, $this->png(64, 64))->assertOk();
        $this->upload(str_repeat('A', 26), $this->png(64, 64))->assertNotFound();
    }

    public function test_customers_and_guests_cannot_touch_thumbnails(): void
    {
        $set = $this->newSet();
        $customer = User::factory()->create();
        $this->actingAs($customer);
        $this->upload($set->public_id, $this->png(64, 64))->assertForbidden();
        $this->deleteJson($this->url($set->public_id))->assertForbidden();
        $this->assertNull($set->fresh()->thumbnail_path);
        $this->assertSame([], Storage::disk('public')->allFiles('exam-thumbnails'));
    }
}
