<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

/**
 * Removes the sample word bank (words, topics, system decks, and the learners' saved copies and progress of those words)
 * to make room for the IELTS vocabulary of VocabularySeeder, and lets a sense hold several example sentences.
 * The product owner approved dropping this data (development stage, no real learners yet). Forward-only.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('user_words')->whereNotNull('word_id')->delete();
        $decks = DB::table('vocab_decks')->whereNull('owner_user_id');
        Storage::disk('local')->delete((clone $decks)->whereNotNull('cover_path')->pluck('cover_path')->all());
        $decks->delete();
        DB::table('vocab_words')->delete();
        DB::table('vocab_topics')->delete();

        Schema::table('vocab_senses', function (Blueprint $table) {
            $table->json('examples')->nullable()->after('meaning_vi');
            $table->dropColumn('example_en');
        });
    }

    public function down(): void
    {
        // Forward-only.
    }
};
