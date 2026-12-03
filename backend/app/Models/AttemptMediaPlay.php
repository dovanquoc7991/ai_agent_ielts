<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** First-play-wins marker for Listening audio (unique per attempt and media asset). */
class AttemptMediaPlay extends Model
{
    protected $fillable = ['exam_attempt_id', 'media_asset_id'];
}
