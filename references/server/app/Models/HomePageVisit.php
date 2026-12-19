<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class HomePageVisit extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'visit_date',
        'visit_count',
    ];

    protected $casts = [
        'visit_date' => 'date',
        'visit_count' => 'integer',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
