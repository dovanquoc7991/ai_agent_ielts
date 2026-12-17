<?php

use Database\Seeders\VocabularySeeder;
use Illuminate\Database\Migrations\Migration;

/**
 * Adds the words that dataset v3 brought to two topics that were already loaded. Runs once, so a word an admin deletes
 * later stays deleted. On a new database there are no topics yet and VocabularySeeder loads everything. Forward-only.
 */
return new class extends Migration
{
    public function up(): void
    {
        app(VocabularySeeder::class)->extend(['education-learning', 'work-career'], 'v3_added');
    }

    public function down(): void
    {
        // Forward-only.
    }
};
