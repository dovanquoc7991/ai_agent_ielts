<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* IELTS vocabulary roadmap (DRAFT): band group of a system deck, App\Enums\IeltsVocabLevel. null = not placed yet. Additive. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vocab_decks', function (Blueprint $table) {
            $table->string('ielts_level', 12)->nullable()->after('level');
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
