<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Section extends Model
{
    protected $fillable = [
        'type',
        'title',
        'explanation',
        'passage',
        'audio_url',
        'backgroundImageURL',
        'time',
        'part_number',
        'locked',
        'isBasic',
        'password',
        'exam_id',
        'examContent',
        'sampleAnswer',
    ];

    public function exam() {
        return $this->belongsTo(Exam::class);
    }

    public function groups() {
        return $this->hasMany(Group::class);
    }

    /**
     * The full tests that this section belongs to.
     */
    public function fullTests()
    {
        return $this->belongsToMany(FullTest::class, 'full_test_section', 'section_id', 'full_test_id');
    }
}
