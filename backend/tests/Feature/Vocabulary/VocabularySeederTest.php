<?php

namespace Tests\Feature\Vocabulary;

use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Games\Generators\ClozeGenerator;
use Database\Seeders\VocabularySeeder;

class VocabularySeederTest extends VocabularyTestCase
{
    public function test_it_loads_twelve_topics_of_three_levels_with_every_word_and_example(): void
    {
        $this->seed(VocabularySeeder::class);

        $this->assertSame(12, VocabTopic::query()->count());
        $this->assertSame(36, VocabDeck::query()->count());
        $this->assertSame(450, VocabWord::query()->where('status', 'PUBLISHED')->count());
        $res = $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/roadmap')->assertOk();
        foreach ($res->json('data.levels') as $level) {
            $this->assertSame(array_keys(VocabularySeeder::NAMES_VI), array_column($level['stages'], 'topic'));
            // Education and Work have been extended.
            $this->assertSame([25, 25, ...array_fill(0, 10, 10)], array_column($level['stages'], 'word_count'));
        }
        // The gap-fill game needs an example with the word as written; these four only have the plural.
        $unusable = VocabWord::query()->with('senses')->get()->reject(fn (VocabWord $w) => (new ClozeGenerator)->eligible(['term' => $w->headword, 'examples' => $w->senses[0]->examples]));
        $this->assertEqualsCanonicalizing(['animal', 'commuter', 'graduate', 'resource'], $unusable->pluck('headword')->all());
        $word = VocabWord::query()->where('headword', 'school')->with('senses')->firstOrFail();
        $this->assertSame(['/skuːl/', 'trường học', 3], [$word->ipa_uk, $word->senses[0]->meaning_vi, count($word->senses[0]->examples)]);
        $this->assertSame('3.0', $word->band_min);
        $this->getJson("/api/v1/vocabulary/words/{$word->public_id}")->assertJsonPath('data.senses.0.example_en', 'My younger sister walks to school every morning.');
        // Every deck can be loaded by a picker in one go.
        $this->getJson('/api/v1/vocabulary/decks?per_page=150')->assertOk()->assertJsonCount(36, 'data')
            ->assertJsonPath('data.0.ielts_level', 'BASIC')->assertJsonPath('data.0.title_vi', 'Giáo dục & Học tập');
    }

    public function test_a_second_run_keeps_what_admins_changed(): void
    {
        $this->seed(VocabularySeeder::class);
        $this->actingAs($this->admin);
        $id = VocabWord::query()->where('headword', 'school')->value('public_id');
        $this->deleteJson("/api/v1/admin/vocabulary/words/{$id}")->assertNoContent();
        $this->seed(VocabularySeeder::class);

        $this->assertSame(449, VocabWord::query()->count());
        $this->assertSame(36, VocabDeck::query()->count());
    }

    public function test_the_v3_migration_extends_loaded_topics_once_and_leaves_the_rest_alone(): void
    {
        $migration = require database_path('migrations/2026_12_29_100000_add_vocabulary_v3_topics_1_2.php');
        $migration->up(); // a new database: nothing to extend
        $this->assertSame(0, VocabWord::query()->count());

        // The state before v3: ten words per level; an admin has added "teacher" with their own meaning since.
        $this->seed(VocabularySeeder::class);
        $topic = VocabTopic::query()->where('slug', 'education-learning')->firstOrFail();
        $decks = VocabDeck::query()->whereHas('topic', fn ($q) => $q->whereIn('slug', ['education-learning', 'work-career']))->pluck('id');
        $added = VocabDeckWord::query()->whereIn('deck_id', $decks)->where('position', '>', 10)->pluck('word_id');
        $this->assertCount(90, $added);
        $teacher = VocabWord::query()->where('headword', 'teacher')->firstOrFail();
        VocabWord::query()->whereKey($added->reject(fn ($id) => $id === $teacher->id)->all())->get()->each->delete();
        $teacher->senses()->update(['meaning_vi' => 'thầy cô']);

        $migration->up();
        $migration->up(); // after a run that stopped halfway: nothing twice

        $this->assertSame(450, VocabWord::query()->count());
        $this->assertSame('thầy cô', $teacher->senses()->value('meaning_vi'));
        $basic = VocabDeck::query()->where('topic_id', $topic->id)->where('ielts_level', 'BASIC')->firstOrFail();
        $words = VocabDeckWord::query()->where('deck_id', $basic->id)->orderBy('position')->with('word')->get()->pluck('word.headword');
        $this->assertCount(25, $words);
        $this->assertSame(['school', 'speak'], [$words->first(), $words->last()]);
    }
}
