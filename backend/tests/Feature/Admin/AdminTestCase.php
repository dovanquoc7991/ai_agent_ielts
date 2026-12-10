<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Auth\AuthTestCase;

abstract class AdminTestCase extends AuthTestCase
{
    protected User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->admin()->create(['password' => self::PASSWORD]);
        Storage::fake('public');
    }

    protected function asAdmin(?User $admin = null): static
    {
        return $this->actingAs($admin ?? $this->admin);
    }

    /** Latest audit row of an action (fails when none). */
    protected function audit(string $action, ?int $subjectId = null): AuditLog
    {
        $q = AuditLog::query()->where('action', $action);
        if ($subjectId !== null) {
            $q->where('subject_id', $subjectId);
        }
        $row = $q->latest('id')->first();
        $this->assertNotNull($row, "No audit row for {$action}");

        return $row;
    }

    /** A real, tiny, valid PNG built without GD. $extra = raw chunks inserted before IDAT. */
    protected function png(int $w = 32, int $h = 32, string $extra = '', string $afterIend = ''): string
    {
        $chunk = fn (string $type, string $data) => pack('N', strlen($data)).$type.$data.pack('N', crc32($type.$data));
        $row = "\x00".str_repeat("\x80", $w);
        $raw = str_repeat($row, $h);

        return "\x89PNG\r\n\x1a\n"
            .$chunk('IHDR', pack('NNCCCCC', $w, $h, 8, 0, 0, 0, 0))
            .$extra
            .$chunk('IDAT', gzcompress($raw))
            .$chunk('IEND', '')
            .$afterIend;
    }

    protected function pngChunk(string $type, string $data): string
    {
        return pack('N', strlen($data)).$type.$data.pack('N', crc32($type.$data));
    }
}
