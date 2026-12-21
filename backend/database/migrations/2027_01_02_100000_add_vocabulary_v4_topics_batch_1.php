<?php

use App\Models\VocabTopic;
use Database\Seeders\VocabularySeeder;
use Illuminate\Database\Migrations\Migration;

/**
 * Loads the first ten "coming soon" IELTS topics of dataset v4 (30 words each, ten per level) on a database where the IELTS
 * vocabulary is already loaded. Runs once: topics that exist are left alone, so what admins change later stays. On a new
 * database there are no topics yet and VocabularySeeder loads everything. Forward-only.
 */
return new class extends Migration
{
    private const TOPICS = [
        'food-nutrition', 'agriculture-farming', 'food-security-hunger', 'animal-welfare-animal-rights', 'wildlife-conservation',
        'parenting-child-development', 'ageing-population', 'gender-equality', 'poverty-income-inequality', 'migration-immigration',
    ];

    public function up(): void
    {
        if (VocabTopic::query()->where('slug', 'education-learning')->exists()) {
            app(VocabularySeeder::class)->addTopics(self::TOPICS);
        }
    }

    public function down(): void
    {
        // Forward-only.
    }
};
