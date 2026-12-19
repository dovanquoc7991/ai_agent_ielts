<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class FullTestResult extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'full_test_id',
        'score',
    ];

    /**
     * Lấy thông tin người dùng đã làm bài test.
     */
    public function user()
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Lấy thông tin bài full test.
     */
    public function fullTest()
    {
        return $this->belongsTo(FullTest::class);
    }
}