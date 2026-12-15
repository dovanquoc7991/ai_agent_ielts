<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A user's consent to AI processing of their writing, for one disclosure version. */
class AiConsent extends Model
{
    use HasFactory;

    protected $fillable = ['user_id', 'version', 'consented_at'];

    protected function casts(): array
    {
        return ['consented_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
