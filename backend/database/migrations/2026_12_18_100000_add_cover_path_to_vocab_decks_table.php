<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vocab_decks', function (Blueprint $table) {
            $table->string('cover_path', 255)->nullable()->after('level');
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
