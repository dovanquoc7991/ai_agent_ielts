<?php

namespace Tests\Feature\Vocabulary;

use App\Models\VocabDeck;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use Database\Seeders\VocabularySeedSeeder;
use Database\Seeders\VocabularyTopicSeeder;

class VocabularySeederTest extends VocabularyTestCase
{
    private function fixture(): string
    {
        $path = tempnam(sys_get_temp_dir(), 'vs');
        file_put_contents($path, $this->csv([
            $this->row(['headword' => 'curriculum', 'pos' => 'noun', 'topics' => 'education']),
            $this->row(['headword' => 'emission', 'pos' => 'noun', 'topics' => 'environment|technology']),
            $this->row(['headword' => 'notopic', 'pos' => 'noun', 'topics' => '']),
        ]));

        return $path;
    }

    private function seedWith(string $path): VocabularySeedSeeder
    {
        $seeder = new VocabularySeedSeeder;
        $seeder->path = $path;

        return $seeder;
    }

    public function test_topic_seeder_creates_the_fourteen_topics_idempotently(): void
    {
        (new VocabularyTopicSeeder)->run();
        (new VocabularyTopicSeeder)->run();
        $this->assertSame(14, VocabTopic::query()->count());
        $t = VocabTopic::query()->where('slug', 'work-career')->firstOrFail();
        $this->assertNotSame('', $t->name_en);
        $this->assertNotSame('', $t->name_vi);
    }

    public function test_seed_seeder_imports_publishes_and_builds_topic_decks(): void
    {
        $path = $this->fixture();
        $seeder = $this->seedWith($path);
        app()->call([$seeder, 'run']);

        $this->assertSame(2, VocabWord::query()->where('status', 'PUBLISHED')->count());
        $this->assertSame('DRAFT', VocabWord::query()->where('headword', 'notopic')->first()->status->value); // no topic: stays DRAFT
        $this->assertSame(['education', 'environment', 'technology'], VocabDeck::query()->with('topic')->get()->pluck('topic.slug')->sort()->values()->all());
        $deck = VocabDeck::query()->whereHas('topic', fn ($q) => $q->where('slug', 'education'))->firstOrFail();
        $this->assertSame('PUBLISHED', $deck->status->value);
        $this->assertNull($deck->owner_user_id);
        $this->assertSame(1, $deck->deckWords()->count());

        // Idempotent: a second run adds nothing.
        app()->call([$seeder, 'run']);
        $this->assertSame(3, VocabWord::query()->count());
        $this->assertSame(3, VocabDeck::query()->count());
        $this->assertSame(1, $deck->deckWords()->count());

        $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/words')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/vocabulary/decks')->assertJsonCount(3, 'data');
        unlink($path);
    }

    public function test_missing_file_is_tolerated(): void
    {
        app()->call([$this->seedWith(sys_get_temp_dir().'/does-not-exist-vocab.csv'), 'run']);
        $this->assertSame(0, VocabWord::query()->count());
    }

    public function test_not_part_of_database_seeder(): void
    {
        $this->assertStringNotContainsString('Vocabulary', (string) file_get_contents(database_path('seeders/DatabaseSeeder.php')));
    }
}
