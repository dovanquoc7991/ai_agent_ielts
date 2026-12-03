<?php

namespace App\Models;

use App\Enums\MediaKind;
use App\Enums\MediaStatus;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MediaAsset extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'public_id', 'kind', 'disk', 'path', 'mime_type', 'size_bytes', 'duration_ms', 'width', 'height', 'sha256',
        'original_name', 'alt_text', 'status', 'source', 'original_content_confirmed_at',
        'original_content_confirmed_by', 'uploaded_by',
    ];

    protected function casts(): array
    {
        return [
            'kind' => MediaKind::class,
            'status' => MediaStatus::class,
            'alt_text' => 'array',
            'size_bytes' => 'integer',
            'duration_ms' => 'integer',
            'original_content_confirmed_at' => 'datetime',
        ];
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by')->withTrashed();
    }

    public function confirmedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'original_content_confirmed_by')->withTrashed();
    }
}
