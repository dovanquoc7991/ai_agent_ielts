<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** AI evaluation requests per user and month (`period` = YYYY-MM, UTC). */
class AiUsageCounter extends Model
{
    use HasFactory;

    protected $fillable = ['user_id', 'period', 'request_count'];

    protected function casts(): array
    {
        return ['request_count' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
