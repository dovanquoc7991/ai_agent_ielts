<?php

namespace App\Models;

use App\Enums\RecordingSegmentStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One uploaded chunk of a recording; `seq` is 0-based and unique per recording. */
class RecordingSegment extends Model
{
    use HasFactory;

    protected $fillable = ['speaking_recording_id', 'seq', 'size_bytes', 'sha256', 'status', 'path', 'received_at'];

    protected $hidden = ['id', 'speaking_recording_id', 'path', 'sha256'];

    protected function casts(): array
    {
        return [
            'seq' => 'integer',
            'size_bytes' => 'integer',
            'status' => RecordingSegmentStatus::class,
            'received_at' => 'datetime',
        ];
    }

    public function recording(): BelongsTo
    {
        return $this->belongsTo(SpeakingRecording::class, 'speaking_recording_id');
    }
}
