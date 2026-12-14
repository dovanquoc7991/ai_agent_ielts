<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_gamification', function (Blueprint $table) {
            $table->string('title_key', 40)->nullable(); // the earned tier badge whose title the learner wears
        });
    }

    public function down(): void {}
};
