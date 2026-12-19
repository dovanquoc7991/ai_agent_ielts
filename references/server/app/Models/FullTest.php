<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class FullTest extends Model
{
    use HasFactory;

    protected $fillable = ['title', 'backgroundImageURL', 'type'];

    /**
     * The sections that belong to the full test.
     */
    public function sections()
    {
        return $this->belongsToMany(Section::class, 'full_test_section', 'full_test_id', 'section_id');
    }
}