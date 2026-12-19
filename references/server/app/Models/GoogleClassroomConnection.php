<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GoogleClassroomConnection extends Model
{
    protected $fillable = [
        'user_id',
        'google_user_id',
        'access_token',
        'refresh_token',
        'token_type',
        'scope',
        'expires_at',
        'connected_at',
        'last_synced_at',
        'metadata',
    ];

    protected $casts = [
        'expires_at' => 'datetime',
        'connected_at' => 'datetime',
        'last_synced_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
