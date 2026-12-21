<?php

namespace Tests\Feature\Vocabulary;

use App\Enums\IeltsVocabLevel;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Games\Generators\ClozeGenerator;
use App\Services\Vocabulary\TopicWordService;
use Database\Seeders\VocabularySeeder;

class VocabularySeederTest extends VocabularyTestCase
{
    private const V4_TOPICS = [
        'food-nutrition', 'agriculture-farming', 'food-security-hunger', 'animal-welfare-animal-rights', 'wildlife-conservation',
        'parenting-child-development', 'ageing-population', 'gender-equality', 'poverty-income-inequality', 'migration-immigration',
    ];

    public function test_it_loads_every_topic_of_three_levels_with_every_word_and_example(): void
    {
        $this->seed(VocabularySeeder::class);

        $this->assertSame(100, VocabTopic::query()->count());
        $this->assertSame(300, VocabDeck::query()->count());
        $this->assertSame(3090, VocabWord::query()->where('status', 'PUBLISHED')->count());
        $res = $this->actingAs($this->learner)->getJson('/api/v1/vocabulary/roadmap')->assertOk();
        foreach ($res->json('data.levels') as $level) {
            // The JSON order: the first twelve, then the 88 stations of the map's "coming soon" list.
            $this->assertSame(array_column(self::dataset(), 'id'), array_column($level['stages'], 'topic'));
            $this->assertSame([...array_keys(VocabularySeeder::NAMES_VI), ...self::V4_TOPICS], array_slice(array_column($level['stages'], 'topic'), 0, 22));
            // Education and Work have been extended.
            $this->assertSame([25, 25, ...array_fill(0, 98, 10)], array_column($level['stages'], 'word_count'));
        }
        $this->assertSame('Thực phẩm & Dinh dưỡng', VocabTopic::query()->where('slug', 'food-nutrition')->value('name_vi'));
        // The gap-fill game needs an example with the word as written; these four only have the plural.
        $unusable = VocabWord::query()->with('senses')->get()->reject(fn (VocabWord $w) => (new ClozeGenerator)->eligible(['term' => $w->headword, 'examples' => $w->senses[0]->examples]));
        $this->assertEqualsCanonicalizing(['animal', 'commuter', 'graduate', 'resource'], $unusable->pluck('headword')->all());
        $word = VocabWord::query()->where('headword', 'school')->with('senses')->firstOrFail();
        $this->assertSame(['/skuːl/', 'trường học', 3], [$word->ipa_uk, $word->senses[0]->meaning_vi, count($word->senses[0]->examples)]);
        $this->assertSame('3.0', $word->band_min);
        $this->getJson("/api/v1/vocabulary/words/{$word->public_id}")->assertJsonPath('data.senses.0.example_en', 'My younger sister walks to school every morning.');
        // Every deck can be loaded by a picker in one go.
        $this->getJson('/api/v1/vocabulary/decks?per_page=500')->assertOk()->assertJsonCount(300, 'data')
            ->assertJsonPath('data.0.ielts_level', 'BASIC')->assertJsonPath('data.0.title_vi', 'Giáo dục & Học tập');
    }

    public function test_a_second_run_keeps_what_admins_changed(): void
    {
        $this->seed(VocabularySeeder::class);
        $this->actingAs($this->admin);
        $id = VocabWord::query()->where('headword', 'school')->value('public_id');
        $this->deleteJson("/api/v1/admin/vocabulary/words/{$id}")->assertNoContent();
        $this->seed(VocabularySeeder::class);

        $this->assertSame(3089, VocabWord::query()->count());
        $this->assertSame(300, VocabDeck::query()->count());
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

        $this->assertSame(3090, VocabWord::query()->count());
        $this->assertSame('thầy cô', $teacher->senses()->value('meaning_vi'));
        $basic = VocabDeck::query()->where('topic_id', $topic->id)->where('ielts_level', 'BASIC')->firstOrFail();
        $words = VocabDeckWord::query()->where('deck_id', $basic->id)->orderBy('position')->with('word')->get()->pluck('word.headword');
        $this->assertCount(25, $words);
        $this->assertSame(['school', 'speak'], [$words->first(), $words->last()]);
    }

    public function test_the_v4_migration_adds_missing_topics_once_and_leaves_loaded_ones_alone(): void
    {
        $migration = require database_path('migrations/2027_01_02_100000_add_vocabulary_v4_topics_batch_1.php');
        $migration->up(); // a new database: nothing to add
        $this->assertSame(0, VocabTopic::query()->count());

        // The state before v4: the ten topics are missing; an admin has put "famine" in an older topic and renamed one.
        $this->seed(VocabularySeeder::class);
        foreach (VocabTopic::query()->whereIn('slug', self::V4_TOPICS)->get() as $topic) {
            $topic->words()->get()->each->delete();
            VocabDeck::query()->where('topic_id', $topic->id)->delete();
            $topic->delete();
        }
        $this->assertSame(2790, VocabWord::query()->count());
        $society = VocabTopic::query()->where('slug', 'society-family')->firstOrFail();
        $society->update(['name_en' => 'Families']);
        app(TopicWordService::class)->add($society, IeltsVocabLevel::FUNDAMENTAL, ['word' => 'famine', 'part_of_speech' => 'noun', 'ipa_uk' => null,
            'vietnamese_meaning' => 'nạn đói', 'english_definition' => 'a lack of food', 'examples' => ['The famine lasted two years.']]);

        $migration->up();
        $migration->up(); // after a run that stopped halfway: nothing twice

        $this->assertSame(100, VocabTopic::query()->count());
        $this->assertSame(300, VocabDeck::query()->count());
        $this->assertSame(3090, VocabWord::query()->count()); // 2790 + 1 + 300 - "famine", which stays where the admin put it
        $this->assertSame('Families', $society->fresh()->name_en);
        $this->assertSame($society->id, VocabWord::query()->where('headword', 'famine')->firstOrFail()->topics()->value('vocab_topics.id'));
        $food = VocabTopic::query()->where('slug', 'food-nutrition')->firstOrFail();
        $this->assertSame(['Food & Nutrition', 'Thực phẩm & Dinh dưỡng'], [$food->name_en, $food->name_vi]);
        $basic = VocabDeck::query()->where('topic_id', $food->id)->where('ielts_level', 'BASIC')->firstOrFail();
        $this->assertNotNull($basic->pack_id);
        $words = VocabDeckWord::query()->where('deck_id', $basic->id)->orderBy('position')->with('word.senses')->get();
        $this->assertCount(10, $words);
        $this->assertSame(['vegetable', 'noun', '/ˈvedʒtəbəl/', 'rau, rau củ', 3], [$words[0]->word->headword, $words[0]->word->pos, $words[0]->word->ipa_uk,
            $words[0]->word->senses[0]->meaning_vi, count($words[0]->word->senses[0]->examples)]);
    }

    public function test_the_second_v4_migration_adds_the_other_78_topics_after_the_loaded_ones(): void
    {
        $migration = require database_path('migrations/2027_01_02_100100_add_vocabulary_v4_topics_batch_2.php');
        // The two v4 migrations name every topic after the first twelve, in the JSON order.
        $batch1 = (new \ReflectionClassConstant(require database_path('migrations/2027_01_02_100000_add_vocabulary_v4_topics_batch_1.php'), 'TOPICS'))->getValue();
        $batch2 = (new \ReflectionClassConstant($migration, 'TOPICS'))->getValue();
        $this->assertSame(array_slice(array_column(self::dataset(), 'id'), 12), [...$batch1, ...$batch2]);
        $migration->up(); // a new database: nothing to add
        $this->assertSame(0, VocabTopic::query()->count());

        // The state before batch 2: the last two stations are missing.
        $this->seed(VocabularySeeder::class);
        $gone = ['work-life-balance-flexible-employment', 'unemployment-job-market-trends'];
        foreach (VocabTopic::query()->whereIn('slug', $gone)->get() as $topic) {
            $topic->words()->get()->each->delete();
            VocabDeck::query()->where('topic_id', $topic->id)->delete();
            $topic->delete();
        }
        $this->assertSame(3030, VocabWord::query()->count());

        $migration->up();
        $migration->up();

        $this->assertSame(100, VocabTopic::query()->count());
        $this->assertSame(3090, VocabWord::query()->count());
        $last = VocabTopic::query()->orderByDesc('position')->firstOrFail();
        $this->assertSame(['unemployment-job-market-trends', 'Thất nghiệp & Xu hướng thị trường lao động'], [$last->slug, $last->name_vi]);
        $advanced = VocabDeck::query()->where('topic_id', $last->id)->where('ielts_level', 'ADVANCED')->firstOrFail();
        $this->assertSame(10, VocabDeckWord::query()->where('deck_id', $advanced->id)->count());
    }

    /** @return list<array<string, mixed>> the topics of the JSON file, in order */
    private static function dataset(): array
    {
        return json_decode((string) file_get_contents(database_path('seeders/data/ielts_vocabulary.json')), true, flags: JSON_THROW_ON_ERROR)['topics'];
    }
}
