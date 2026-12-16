<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Heart restoration (HRT-05, HRT-07, DRAFT): hearts given back by restore sessions and by time. deficit = used_count - restored_count - regen_count. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_heart_usages', function (Blueprint $table) {
            $table->unsignedTinyInteger('restored_count')->default(0)->after('used_count');
            $table->unsignedTinyInteger('regen_count')->default(0)->after('restored_count');
            $table->timestamp('regen_anchor_at')->nullable()->after('regen_count');
        });
    }

    public function down(): void {}
};
