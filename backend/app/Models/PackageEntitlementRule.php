<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PackageEntitlementRule extends Model
{
    use HasFactory;

    protected $fillable = ['package_id', 'kind', 'config'];

    protected function casts(): array
    {
        return ['config' => 'array'];
    }

    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class);
    }
}
