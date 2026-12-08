<?php

namespace Database\Seeders;

use App\Enums\UserWordSource;
use App\Enums\UserWordState;
use App\Enums\VocabWordStatus;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabWord;
use App\Services\Vocabulary\SrsScheduler;
use App\Services\Vocabulary\VocabularyText;
use Illuminate\Database\Seeder;

/**
 * DEV ONLY (never part of DatabaseSeeder): gives a demo learner saved words in every learning state so the review,
 * progress and games screens have something to show. Run after VocabularySeedSeeder:
 *   php artisan db:seed --class=VocabularyDemoSeeder
 * It uses
 * student@example.com and does nothing if that user or the published word bank is missing. Idempotent.
 */
class VocabularyDemoSeeder extends Seeder
{
    public function run(): void
    {
        $user = User::query()->where('email', 'student@example.com')->first();
        if (! $user) {
            $this->command?->warn('Demo user student@example.com not found; nothing seeded.');

            return;
        }
        $words = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)->with('senses')->orderBy('headword_key')->limit(45)->get();
        if ($words->count() < 20) {
            $this->command?->warn('Run VocabularySeedSeeder first (fewer than 20 published words).');

            return;
        }

        $today = now(SrsScheduler::timezone())->startOfDay();
        $created = 0;
        foreach ($words->values() as $i => $word) {
            $sense = $word->senses->first();
            [$state, $box, $dueOffset] = match (true) {
                $i < 12 => [UserWordState::NEW, 0, null],            // not studied yet (new cards)
                $i < 24 => [UserWordState::LEARNING, 1 + $i % 2, -($i % 3)],   // overdue / due today
                $i < 34 => [UserWordState::REVIEWING, 3 + $i % 2, 2 + $i % 5], // due later
                default => [UserWordState::MASTERED, 5, 10 + $i % 6],
            };
            $row = UserWord::query()->withTrashed()->firstOrNew(['user_id' => $user->id, 'term_key' => VocabularyText::key($word->headword), 'pos' => $word->pos]);
            if ($row->exists) {
                continue;
            }
            $row->fill([
                'word_id' => $word->id,
                'term' => $word->headword,
                'meaning' => $sense?->meaning_vi,
                'source' => UserWordSource::BANK,
                'state' => $state,
                'box' => $box,
                'due_on' => $dueOffset === null ? null : $today->copy()->addDays($dueOffset)->toDateString(),
                'reps' => $box * 2,
                'lapses' => $i === 13 ? 5 : 0,
                'leech' => $i === 13,
                'consecutive_correct' => $state === UserWordState::MASTERED ? 3 : 0,
                'last_reviewed_at' => $state === UserWordState::NEW ? null : now()->subDays(2),
            ])->save();
            $created++;
        }

        foreach ([['kerfuffle', 'Chuyện om sòm', 'There was a kerfuffle at the entrance.'], ['cohesive', 'Gắn kết, mạch lạc', 'A cohesive essay is easy to follow.']] as [$term, $meaning, $example]) {
            UserWord::query()->firstOrCreate(
                ['user_id' => $user->id, 'term_key' => VocabularyText::key($term), 'pos' => ''],
                ['term' => $term, 'meaning' => $meaning, 'example' => $example, 'source' => UserWordSource::MANUAL, 'state' => UserWordState::NEW],
            );
        }

        $this->command?->info("Demo vocabulary: {$created} saved bank words added for student@example.com (12 new, 12 learning, 10 reviewing, rest mastered, 1 difficult).");
    }
}
