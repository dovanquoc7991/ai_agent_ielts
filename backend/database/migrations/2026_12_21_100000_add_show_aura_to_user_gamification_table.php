<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_gamification', function (Blueprint $table) {
            $table->boolean('show_aura')->default(true);
        });
    }

    public function down(): void {}
};
