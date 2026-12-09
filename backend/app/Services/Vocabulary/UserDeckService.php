<?php

namespace App\Services\Vocabulary;

use App\Enums\VocabDeckStatus;
use App\Enums\VocabWordStatus;
use App\Exceptions\ReasonedValidationException;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabDeck;
use App\Models\VocabDeckWord;
use App\Models\VocabWord;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Learner view of decks: PUBLISHED system decks plus the learner's own decks, and CRUD on the learner's own decks
 * (VOC-27). Another user's deck and every system deck write are 404. A pivot row holds exactly one of a bank word
 * or a learner word; that rule lives here (the database does not enforce it).
 */
class UserDeckService
{
    public function __construct(private readonly WordBankService $bank) {}

    private function visible(User $user): Builder
    {
        return VocabDeck::query()->where(fn ($q) => $q
            ->where(fn ($s) => $s->whereNull('owner_user_id')->where('status', VocabDeckStatus::PUBLISHED->value))
            ->orWhere('owner_user_id', $user->id));
    }

    public function paginate(User $user, int $perPage, string $sort = 'position'): LengthAwarePaginator
    {
        $query = $this->visible($user)->with('topic')->orderByRaw('owner_user_id is not null');
        if ($sort === 'newest') {
            $query->orderByDesc('created_at')->orderBy('position');
        } else {
            $query->orderBy('position');
        }
        $page = $query->orderBy('title')->orderBy('id')->paginate($perPage)->withQueryString();
        $this->countWords($page->getCollection());

        return $page;
    }

    /** Visible deck by public id (own, or PUBLISHED system). 404 otherwise, or null when $fail is false. */
    public function findVisible(User $user, string $publicId, bool $fail = true): ?VocabDeck
    {
        $query = $this->visible($user)->with('topic')->where('public_id', $publicId);
        $deck = $fail ? $query->firstOrFail() : $query->first();
        if ($deck) {
            $this->countWords(collect([$deck]));
        }

        return $deck;
    }

    public function findOwned(User $user, string $publicId): VocabDeck
    {
        $deck = VocabDeck::query()->where('owner_user_id', $user->id)->where('public_id', $publicId)->with('topic')->firstOrFail();
        $this->countWords(collect([$deck]));

        return $deck;
    }

    public function create(User $user, array $data): VocabDeck
    {
        $deck = DB::transaction(function () use ($user, $data) {
            User::query()->whereKey($user->id)->lockForUpdate()->first(); // serialise so the cap cannot be overshot
            $max = (int) config('vocabulary.limits.decks');
            if (VocabDeck::query()->where('owner_user_id', $user->id)->count() >= $max) {
                throw ReasonedValidationException::reason('limit_reached', ['title' => "You can keep at most {$max} decks."]);
            }

            return VocabDeck::create($data + ['owner_user_id' => $user->id, 'status' => VocabDeckStatus::PUBLISHED]);
        });

        return $deck->refresh()->load('topic')->setAttribute('word_count', 0)->syncOriginalAttribute('word_count');
    }

    public function update(VocabDeck $deck, array $data): VocabDeck
    {
        $deck->fill($data)->save();

        return $deck;
    }

    public function delete(VocabDeck $deck): void
    {
        $deck->delete();
    }

    /**
     * Words of a visible deck, in order: bank words (PUBLISHED only, with the saved flag) and the owner's saved words.
     *
     * @return Collection<int, array{position: int, word: ?VocabWord, user_word: ?UserWord}>
     */
    public function items(User $user, VocabDeck $deck): Collection
    {
        $rows = $deck->deckWords()->with(['word' => fn ($q) => $q->with(['senses', 'topics']), 'userWord.word.senses', 'userWord.word.topics'])->get();
        $words = $rows->pluck('word')->filter(fn ($w) => $w && $w->status === VocabWordStatus::PUBLISHED)->values();
        $this->bank->annotateSaved($user, $words);

        return $rows->map(function ($r) use ($deck) {
            $word = $r->word?->status === VocabWordStatus::PUBLISHED ? $r->word : null;
            $own = $r->userWord?->user_id === $deck->owner_user_id ? $r->userWord : null;

            return ['position' => $r->position, 'word' => $word, 'user_word' => $own];
        })->filter(fn ($i) => $i['word'] || $i['user_word'])->values();
    }

    /**
     * Adds a bank word or one of the learner's words to an own deck; `$ref` is the public id of either.
     * Idempotent.
     */
    public function addWord(User $user, VocabDeck $deck, string $ref): void
    {
        [$word, $own] = $this->resolve($user, $ref, true);
        DB::transaction(function () use ($deck, $word, $own) {
            VocabDeck::query()->whereKey($deck->id)->lockForUpdate()->first(); // serialise so the cap cannot be overshot
            $column = $word ? 'word_id' : 'user_word_id';
            $attrs = ['deck_id' => $deck->id, $column => ($word ?? $own)->id];
            if (VocabDeckWord::query()->where($attrs)->exists()) {
                return; // idempotent
            }
            $max = (int) config('vocabulary.limits.deck_words');
            if (VocabDeckWord::query()->where('deck_id', $deck->id)->count() >= $max) {
                throw ReasonedValidationException::reason('limit_reached', ['word' => "A deck can hold at most {$max} words."]);
            }
            VocabDeckWord::create($attrs + ['position' => (int) VocabDeckWord::query()->where('deck_id', $deck->id)->max('position') + 1]);
        });
    }

    public function removeWord(User $user, VocabDeck $deck, string $ref): void
    {
        [$word, $own] = $this->resolve($user, $ref, false);
        VocabDeckWord::query()->where('deck_id', $deck->id)
            ->where($word ? 'word_id' : 'user_word_id', ($word ?? $own)->id)->delete();
    }

    /** @return array{0: ?VocabWord, 1: ?UserWord} exactly one is set, else 404 */
    private function resolve(User $user, string $ref, bool $publishedOnly): array
    {
        $own = UserWord::query()->where('user_id', $user->id)->where('public_id', $ref)->first();
        if ($own) {
            return [null, $own];
        }
        $query = VocabWord::query()->where('public_id', $ref);
        if ($publishedOnly) {
            $query->where('status', VocabWordStatus::PUBLISHED->value);
        }

        return [$query->firstOrFail(), null];
    }

    /** Sets `word_count` (visible words) on each deck with two grouped queries. */
    private function countWords(Collection $decks): void
    {
        $ids = $decks->pluck('id');
        $bank = VocabDeckWord::query()->whereIn('deck_id', $ids)->join('vocab_words', 'vocab_words.id', '=', 'vocab_deck_words.word_id')
            ->where('vocab_words.status', VocabWordStatus::PUBLISHED->value)->groupBy('deck_id')->selectRaw('deck_id, count(*) as n')->pluck('n', 'deck_id');
        $own = VocabDeckWord::query()->whereIn('deck_id', $ids)->join('user_words', 'user_words.id', '=', 'vocab_deck_words.user_word_id')
            ->whereNull('user_words.deleted_at')->groupBy('deck_id')->selectRaw('deck_id, count(*) as n')->pluck('n', 'deck_id');
        foreach ($decks as $deck) {
            $deck->setAttribute('word_count', (int) ($bank[$deck->id] ?? 0) + (int) ($own[$deck->id] ?? 0));
            $deck->syncOriginalAttribute('word_count'); // a computed value, never written back
        }
    }
}
