<?php

namespace App\Models\Concerns;

use Illuminate\Support\Str;

/** Generates the ULID `public_id` on create; for revisioned rows `lineage_id` defaults to it (revision 1). */
trait HasPublicId
{
    protected static function bootHasPublicId(): void
    {
        static::creating(function ($model) {
            $model->public_id ??= (string) Str::ulid();
            if (in_array('lineage_id', $model->getFillable(), true)) {
                $model->lineage_id ??= $model->public_id;
            }
        });
    }
}
