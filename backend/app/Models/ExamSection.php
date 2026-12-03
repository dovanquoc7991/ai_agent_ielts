<?php

namespace App\Models;

use App\Enums\Skill;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExamSection extends Model
{
    use HasFactory;

    protected $fillable = ['exam_version_id', 'skill', 'position', 'title', 'config'];

    protected function casts(): array
    {
        return ['skill' => Skill::class, 'config' => 'array', 'position' => 'integer'];
    }

    public function version(): BelongsTo
    {
        return $this->belongsTo(ExamVersion::class, 'exam_version_id');
    }

    public function parts(): HasMany
    {
        return $this->hasMany(ExamPart::class)->orderBy('position');
    }
}
