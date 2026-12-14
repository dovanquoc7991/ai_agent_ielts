<?php

namespace App\Services\Games;

use App\Enums\GameSourceKind;
use App\Enums\VocabWordStatus;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeckWord;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use App\Services\Vocabulary\UserDeckService;
use App\Services\Vocabulary\UserWordService;
use App\Services\Vocabulary\VocabularyText;
use Illuminate\Support\Facades\DB;

/**
 * Loads the words of a game source as plain arrays (see RoundGenerator for the shape). Only the learner's own data and
 * PUBLISHED bank words are read. A seeded sample of at most `pool_max` words is loaded, so a 5000-word list stays cheap
 * and the same seed always yields the same pool.
 */
class GameWordPool
{
    public function __construct(private readonly UserDeckService $decks, private readonly UserWordService $words) {}

    /**
     * 404 for an unknown deck/topic (or another learner's deck).
     *
     * @return array{words: list<array<string, mixed>>, fallback: list<array<string, mixed>>}
     */
    public function load(User $user, GameSourceKind $kind, ?string $ref, int $seed): array
    {
        $refs = match ($kind) {
            GameSourceKind::MY_WORDS => UserWord::query()->where('user_id', $user->id)->where('suspended', false)->orderBy('id')->pluck('id')
                ->map(fn ($id) => ['uw' => $id, 'w' => null])->all(),
            GameSourceKind::REVIEW => $this->words->whereNeedsReview(UserWord::query()->where('user_id', $user->id))->orderBy('id')->pluck('id')
                ->map(fn ($id) => ['uw' => $id, 'w' => null])->all(),
            GameSourceKind::TOPIC => $this->topicRefs((string) $ref),
            GameSourceKind::DECK => $this->deckRefs($user, (string) $ref),
        };
        $refs = array_slice((new SeededRandom($seed))->shuffle($refs), 0, (int) config('vocabulary.games.pool_max', 80));

        $uwRows = UserWord::query()->where('user_id', $user->id)->whereIn('id', array_filter(array_column($refs, 'uw')))
            ->with(['word.senses', 'word.topics'])->get()->keyBy('id');
        $wRows = VocabWord::query()->whereIn('id', array_filter(array_column($refs, 'w')))->where('status', VocabWordStatus::PUBLISHED->value)
            ->with(['senses', 'topics'])->get()->keyBy('id');
        $ownByWord = UserWord::query()->where('user_id', $user->id)->whereIn('word_id', $wRows->keys())->pluck('id', 'word_id');

        $words = [];
        foreach ($refs as $r) {
            $entry = null;
            if ($r['uw'] !== null && isset($uwRows[$r['uw']])) {
                $entry = $this->fromUserWord($uwRows[$r['uw']]);
            } elseif ($r['w'] !== null && isset($wRows[$r['w']])) {
                $entry = $this->fromBankWord($wRows[$r['w']], $ownByWord[$r['w']] ?? null);
            }
            if ($entry !== null && $entry['key'] !== '') {
                $words[$entry['key'].'|'.$entry['pos']] ??= $entry;
            }
        }
        $words = array_values($words);

        $used = array_filter(array_column($words, 'w'));
        $fallback = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)->whereNotIn('id', $used)->with('senses')
            ->orderBy('id')->limit((int) config('vocabulary.games.fallback_distractors', 40))->get()
            ->map(fn (VocabWord $w) => $this->fromBankWord($w, null))->filter(fn ($e) => $e !== null)->values()->all();

        return ['words' => $words, 'fallback' => $fallback];
    }

    /** @return list<array{uw: ?int, w: ?int}> */
    private function topicRefs(string $slug): array
    {
        $topic = VocabTopic::query()->where('slug', $slug)->firstOrFail();

        return VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)
            ->whereIn('id', DB::table('vocab_word_topic')->where('topic_id', $topic->id)->select('word_id'))
            ->orderBy('id')->pluck('id')->map(fn ($id) => ['uw' => null, 'w' => $id])->all();
    }

    /** @return list<array{uw: ?int, w: ?int}> */
    private function deckRefs(User $user, string $publicId): array
    {
        $deck = $this->decks->findVisible($user, $publicId);

        return VocabDeckWord::query()->where('deck_id', $deck->id)->orderBy('position')->orderBy('id')->get(['word_id', 'user_word_id'])
            ->map(fn ($r) => ['uw' => $r->user_word_id, 'w' => $r->word_id])->all();
    }

    private function fromUserWord(UserWord $u): ?array
    {
        if ($u->word_id === null) {
            return $this->entry($u->id, null, $u->term, (string) $u->pos, (string) $u->meaning, array_filter([$u->example]), []);
        }
        $word = $u->word;
        if ($word === null || $word->status !== VocabWordStatus::PUBLISHED) {
            return null; // same rule as the review card: an unpublished bank word is not playable
        }

        return $this->fromBankWord($word, $u->id);
    }

    private function fromBankWord(VocabWord $w, ?int $userWordId): ?array
    {
        $sense = $w->senses->first();
        if ($sense === null) {
            return null;
        }
        $meaning = trim($sense->definition_en) !== '' ? $sense->definition_en : $sense->meaning_vi;

        return $this->entry($userWordId, $w->id, $w->headword, (string) $w->pos, (string) $meaning,
            $w->senses->pluck('example_en')->filter()->values()->all(), $w->relationLoaded('topics') ? $w->topics->pluck('id')->all() : []);
    }

    private function entry(?int $uw, ?int $w, string $term, string $pos, string $meaning, array $examples, array $topics): array
    {
        return [
            'uw' => $uw, 'w' => $w, 'term' => VocabularyText::clean($term), 'key' => VocabularyText::key($term), 'pos' => VocabularyText::pos($pos),
            'meaning' => VocabularyText::clean($meaning), 'examples' => array_map([VocabularyText::class, 'clean'], array_values($examples)),
            'topics' => array_values($topics),
        ];
    }
}
