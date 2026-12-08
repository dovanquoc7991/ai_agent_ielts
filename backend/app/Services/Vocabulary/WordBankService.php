<?php

namespace App\Services\Vocabulary;

use App\Enums\VocabWordStatus;
use App\Models\User;
use App\Models\UserWord;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Pagination\LengthAwarePaginator;

/** Learner read side of the word bank: PUBLISHED words only, annotated with the learner's own saved state. */
class WordBankService
{
    /** @return Collection<int, VocabTopic> with `words_count` of PUBLISHED words */
    public function topics(): Collection
    {
        return VocabTopic::query()
            ->withCount(['words as words_count' => fn ($q) => $q->where('status', VocabWordStatus::PUBLISHED->value)])
            ->orderBy('position')->orderBy('name_en')->get();
    }

    /** @param array<string, mixed> $f validated filters: q, topic (slug), cefr, pos */
    public function paginate(User $user, array $f, int $perPage): LengthAwarePaginator
    {
        $query = VocabWord::query()->where('status', VocabWordStatus::PUBLISHED->value)->with(['senses', 'topics']);
        $prefix = null;
        if ($like = VocabularyText::like($f['q'] ?? null)) {
            $query->where(fn ($q) => $q->where('headword_key', 'like', $like)->orWhere('headword', 'like', $like));
            $prefix = rtrim(ltrim($like, '%'), '%').'%';
        }
        if (! empty($f['topic'])) {
            $query->whereHas('topics', fn ($q) => $q->where('slug', $f['topic']));
        }
        if (! empty($f['cefr'])) {
            $query->where('cefr', $f['cefr']);
        }
        if (! empty($f['pos'])) {
            $query->where('pos', VocabularyText::pos($f['pos']));
        }
        if ($prefix !== null) {
            $query->orderByRaw('headword_key like ? desc', [mb_strtolower($prefix)]);
        }
        $page = $query->orderBy('headword_key')->orderBy('id')->paginate($perPage)->withQueryString();
        $this->annotateSaved($user, $page->getCollection());

        return $page;
    }

    public function find(User $user, string $publicId): VocabWord
    {
        $word = VocabWord::query()->where('public_id', $publicId)->where('status', VocabWordStatus::PUBLISHED->value)
            ->with(['senses', 'topics'])->firstOrFail();
        $this->annotateSaved($user, collect([$word]));

        return $word;
    }

    /** Sets the non-persisted `learner_word_id` (the learner's user_word public id, or null) on each word. */
    public function annotateSaved(User $user, iterable $words): void
    {
        $words = collect($words);
        $saved = UserWord::query()->where('user_id', $user->id)->whereIn('word_id', $words->pluck('id'))->pluck('public_id', 'word_id');
        foreach ($words as $word) {
            $word->setAttribute('learner_word_id', $saved[$word->id] ?? null);
        }
    }
}
