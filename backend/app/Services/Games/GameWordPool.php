<?php

namespace App\Services\Games;

use App\Enums\GameSourceKind;
use App\Enums\VocabWordStatus;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeckWord;
use App\Models\VocabReview;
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
            GameSourceKind::MISTAKES => $this->mistakeRefs($user),
            GameSourceKind::TOPIC => $this->topicRefs((string) $ref),
            GameSourceKind::DECK => $this->deckRefs($user, (string) $ref),
        };
        $refs = array_slice((new SeededRandom($seed))->shuffle($refs), 0, (int) config('vocabulary.games.pool_max', 80));

        return $this->loadRefs($user, $refs);
    }

    /**
     * Words of explicit refs, in the given order (first occurrence of a word wins). Same shape as load().
     *
     * @param  list<array{uw: ?int, w: ?int}>  $refs
     * @return array{words: list<array<string, mixed>>, fallback: list<array<string, mixed>>}
     */
    public function loadRefs(User $user, array $refs): array
    {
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

    /** Distinct playable words of the learner's mistakes (with a meaning). */
    public function mistakeWordCount(User $user): int
    {
        return count(array_filter($this->load($user, GameSourceKind::MISTAKES, null, 1)['words'], fn ($w) => $w['meaning'] !== ''));
    }

    /**
     * Words whose latest applied review was AGAIN, and words answered wrong in a game round (HRT-02). The newest few
     * hundred of each are candidates; the caller's seeded shuffle picks from them.
     *
     * @return list<array{uw: ?int, w: ?int}>
     */
    private function mistakeRefs(User $user): array
    {
        $reviews = VocabReview::latestMissedWordIds($user->id)->orderByDesc('r.id')->limit(200)->pluck('r.user_word_id');
        $games = DB::table('game_rounds as gr')->join('game_sessions as gs', 'gs.id', '=', 'gr.session_id')
            ->where('gs.user_id', $user->id)->where('gr.is_correct', false)->where(fn ($q) => $q->whereNotNull('gr.user_word_id')->orWhereNotNull('gr.word_id'))
            ->orderByDesc('gr.id')->limit(200)->get(['gr.user_word_id', 'gr.word_id']);

        $refs = [];
        foreach ($reviews as $uw) {
            $refs['uw'.$uw] = ['uw' => (int) $uw, 'w' => null];
        }
        foreach ($games as $g) {
            $refs[$g->user_word_id !== null ? 'uw'.$g->user_word_id : 'w'.$g->word_id] ??= ['uw' => $g->user_word_id !== null ? (int) $g->user_word_id : null, 'w' => $g->user_word_id !== null ? null : (int) $g->word_id];
        }

        return array_values($refs);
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
            $w->senses->flatMap(fn ($s) => $s->examples ?? [])->filter()->values()->all(), $w->relationLoaded('topics') ? $w->topics->pluck('id')->all() : []);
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
