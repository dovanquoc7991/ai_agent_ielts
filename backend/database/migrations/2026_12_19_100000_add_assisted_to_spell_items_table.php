<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('spell_items', function (Blueprint $table) {
            // The learner opened the transcript before answering this item (the answer still scores normally).
            $table->boolean('assisted')->default(false)->after('plays');
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
