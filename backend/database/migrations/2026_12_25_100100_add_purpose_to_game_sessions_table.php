<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Heart restoration (HRT-01..06, DRAFT): a game session may be a restore session. need_correct is the pass mark of a
   restore session; hearts_awarded (0|1) is its stored result. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('game_sessions', function (Blueprint $table) {
            $table->string('purpose', 16)->default('NORMAL')->after('user_id');
            $table->unsignedTinyInteger('need_correct')->nullable()->after('round_count');
            $table->unsignedTinyInteger('hearts_awarded')->default(0)->after('xp_awarded');
            $table->index(['user_id', 'purpose', 'status']);
        });
    }

    public function down(): void {}
};
