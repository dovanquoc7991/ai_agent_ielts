<?php

namespace Database\Seeders;

use App\Enums\VocabDeckStatus;
use App\Enums\VocabWordStatus;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Vocabulary\WordCsvService;
use Illuminate\Database\Seeder;

/**
 * Vocabulary Track VT-1 (DRAFT): imports database/seeders/data/vocabulary_seed.csv through the CSV import service,
 * PUBLISHES the valid rows and builds one system deck per topic (CEFR-agnostic). Idempotent: existing headword + pos
 * are reported as duplicates and left alone. Not part of DatabaseSeeder (production).
 *
 * NOTE: the Vietnamese meanings still need native-speaker review before production use.
 */
class VocabularySeedSeeder extends Seeder
{
    /** Overridable so tests can use a tiny fixture. */
    public ?string $path = null;

    public function run(WordCsvService $csv): void
    {
        $path = $this->path ?? database_path('seeders/data/vocabulary_seed.csv');
        if (! is_file($path)) {
            $this->command?->warn("Vocabulary seed file not found ({$path}); nothing imported.");

            return;
        }

        $this->call(VocabularyTopicSeeder::class);
        $report = $csv->import($path, false, null, null, publish: true);
        $this->command?->info(sprintf(
            'Vocabulary seed: %d created (%d published), %d duplicate, %d skipped, %d row(s) with errors.',
            $report['words_created'], $report['words_published'], $report['words_duplicate'], $report['words_skipped'], $report['rows_with_errors'],
        ));
        foreach (array_filter($report['rows'], fn ($r) => $r['errors'] !== []) as $row) {
            $this->command?->warn("  line {$row['line']}: ".implode(' ', $row['errors']));
        }

        $this->buildTopicDecks();
    }

    private function buildTopicDecks(): void
    {
        $position = 0;
        foreach (VocabTopic::query()->orderBy('position')->get() as $topic) {
            $ids = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)
                ->whereHas('topics', fn ($q) => $q->where('topic_id', $topic->id))->orderBy('headword_key')->pluck('id');
            if ($ids->isEmpty()) {
                continue;
            }
            $deck = VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->first()
                ?? VocabDeck::create(['owner_user_id' => null, 'topic_id' => $topic->id, 'title' => $topic->name_en,
                    'status' => VocabDeckStatus::PUBLISHED, 'position' => ++$position]);
            $have = VocabDeckWord::query()->where('deck_id', $deck->id)->pluck('word_id')->all();
            $next = (int) VocabDeckWord::query()->where('deck_id', $deck->id)->max('position');
            foreach ($ids->diff($have) as $wordId) {
                VocabDeckWord::create(['deck_id' => $deck->id, 'word_id' => $wordId, 'position' => ++$next]);
            }
        }
    }
}
