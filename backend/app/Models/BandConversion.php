<?php

namespace App\Models;

use App\Enums\Module;
use App\Enums\Skill;
use Illuminate\Database\Eloquent\Model;

/** Raw score (out of 40) to band lookup: the row with the largest raw_min <= raw; module null = any module. */
class BandConversion extends Model
{
    protected $fillable = ['skill', 'module', 'raw_min', 'band'];

    protected function casts(): array
    {
        return [
            'skill' => Skill::class,
            'module' => Module::class,
            'raw_min' => 'integer',
            'band' => 'decimal:1',
        ];
    }
}
