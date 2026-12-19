<?php

namespace App\Services\Vocabulary;

use App\Models\User;
use App\Models\Vocabulary;
use App\Models\VocabularyExample;
use App\Models\VocabularyExampleFavorite;
use App\Models\VocabularyUserState;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class VocabularyService
{
    private const SCALAR_FIELDS = [
        'term',
        'type',
        'ipa',
        'part_of_speech',
        'definition_en',
        'meaning_vi',
        'level',
        'topic',
        'usage_note',
        'creation_mode',
        'status',
    ];

    /* ------------------------------------------------------------------
     | Admin
     * ------------------------------------------------------------------ */

    public function adminPaginate(array $filters, int $perPage): LengthAwarePaginator
    {
        $query = Vocabulary::query()->withCount('examples');

        $this->applySearch($query, $filters['search'] ?? null);

        foreach (['type', 'level', 'status', 'creation_mode'] as $field) {
            if (!empty($filters[$field])) {
                $query->where($field, $filters[$field]);
            }
        }

        return $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString()
            ->through(static fn (Vocabulary $vocabulary) => VocabularyPresenter::summary($vocabulary));
    }

    public function create(array $data, ?User $author): Vocabulary
    {
        return DB::transaction(function () use ($data, $author) {
            $vocabulary = new Vocabulary();
            $this->fill($vocabulary, $data);
            $vocabulary->created_by = $author?->id;
            $vocabulary->save();

            $this->syncExamples($vocabulary, $data['examples'] ?? []);

            return $vocabulary->fresh(['examples']);
        });
    }

    public function update(Vocabulary $vocabulary, array $data): Vocabulary
    {
        return DB::transaction(function () use ($vocabulary, $data) {
            $this->fill($vocabulary, $data);
            $vocabulary->save();

            // Only sync when the client sent the key, so a partial body never wipes examples.
            if (array_key_exists('examples', $data)) {
                $this->syncExamples($vocabulary, $data['examples'] ?? []);
            }

            return $vocabulary->fresh(['examples']);
        });
    }

    public function updateStatus(Vocabulary $vocabulary, string $status): Vocabulary
    {
        $this->applyStatus($vocabulary, $status);
        $vocabulary->save();

        return $vocabulary->fresh(['examples']);
    }

    /* ------------------------------------------------------------------
     | Student
     * ------------------------------------------------------------------ */

    public function topics(): array
    {
        return Vocabulary::published()
            ->whereNotNull('topic')
            ->where('topic', '!=', '')
            ->distinct()
            ->orderBy('topic')
            ->pluck('topic')
            ->values()
            ->all();
    }

    public function studentPaginate(User $user, array $filters, int $perPage): LengthAwarePaginator
    {
        $userId = $user->id;

        $query = Vocabulary::published()
            ->withCount('examples')
            ->with(['userStates' => static fn ($q) => $q->where('user_id', $userId)]);

        $this->applySearch($query, $filters['search'] ?? null);

        foreach (['topic', 'level', 'type'] as $field) {
            if (!empty($filters[$field])) {
                $query->where($field, $filters[$field]);
            }
        }

        switch ($filters['progress'] ?? null) {
            case 'learned':
                $query->whereHas('userStates', static fn ($q) => $q->where('user_id', $userId)->where('is_learned', true));
                break;
            case 'favorite':
                $query->whereHas('userStates', static fn ($q) => $q->where('user_id', $userId)->where('is_favorite', true));
                break;
            case 'new':
                $query->whereDoesntHave('userStates', static fn ($q) => $q->where('user_id', $userId)->where('is_learned', true));
                break;
        }

        return $query
            ->orderBy('term')
            ->orderBy('id')
            ->paginate($perPage)
            ->withQueryString()
            ->through(static fn (Vocabulary $vocabulary) => VocabularyPresenter::studentSummary($vocabulary));
    }

    public function studentDetail(User $user, int $id): array
    {
        $userId = $user->id;

        $vocabulary = Vocabulary::published()
            ->with([
                'examples' => static fn ($q) => $q->withExists([
                    'favorites as is_favorite' => static fn ($f) => $f->where('user_id', $userId),
                ]),
                'userStates' => static fn ($q) => $q->where('user_id', $userId),
            ])
            ->findOrFail($id);

        $prevId = Vocabulary::published()
            ->where(static fn ($q) => $q->where('term', '<', $vocabulary->term)
                ->orWhere(static fn ($q) => $q->where('term', $vocabulary->term)->where('id', '<', $vocabulary->id)))
            ->orderByDesc('term')
            ->orderByDesc('id')
            ->value('id');

        $nextId = Vocabulary::published()
            ->where(static fn ($q) => $q->where('term', '>', $vocabulary->term)
                ->orWhere(static fn ($q) => $q->where('term', $vocabulary->term)->where('id', '>', $vocabulary->id)))
            ->orderBy('term')
            ->orderBy('id')
            ->value('id');

        return VocabularyPresenter::studentDetail(
            $vocabulary,
            $prevId !== null ? (int) $prevId : null,
            $nextId !== null ? (int) $nextId : null,
        );
    }

    public function updateState(User $user, int $vocabularyId, array $data): array
    {
        $vocabulary = Vocabulary::published()->findOrFail($vocabularyId);

        $state = VocabularyUserState::firstOrCreate([
            'user_id' => $user->id,
            'vocabulary_id' => $vocabulary->id,
        ]);

        if (array_key_exists('is_learned', $data) && $data['is_learned'] !== null) {
            $learned = (bool) $data['is_learned'];
            if ($learned && !$state->is_learned) {
                $state->learned_at = now();
            } elseif (!$learned) {
                $state->learned_at = null;
            }
            $state->is_learned = $learned;
        }

        if (array_key_exists('is_favorite', $data) && $data['is_favorite'] !== null) {
            $state->is_favorite = (bool) $data['is_favorite'];
        }

        $state->save();

        return VocabularyPresenter::state($state);
    }

    public function setExampleFavorite(User $user, int $exampleId, bool $favorite): array
    {
        $example = VocabularyExample::query()
            ->whereKey($exampleId)
            ->whereHas('vocabulary', static fn ($q) => $q->where('status', 'published'))
            ->firstOrFail();

        $attributes = ['user_id' => $user->id, 'vocabulary_example_id' => $example->id];

        if ($favorite) {
            VocabularyExampleFavorite::firstOrCreate($attributes);
        } else {
            VocabularyExampleFavorite::where($attributes)->delete();
        }

        return ['is_favorite' => $favorite];
    }

    /* ------------------------------------------------------------------
     | Internals
     * ------------------------------------------------------------------ */

    private function applySearch(Builder $query, mixed $search): void
    {
        $search = is_string($search) ? trim($search) : '';
        if ($search === '') {
            return;
        }

        $like = '%' . addcslashes($search, '\\%_') . '%';

        $query->where(static fn ($q) => $q->where('term', 'like', $like)->orWhere('meaning_vi', 'like', $like));
    }

    private function fill(Vocabulary $vocabulary, array $data): void
    {
        foreach (self::SCALAR_FIELDS as $field) {
            if ($field === 'status' || !array_key_exists($field, $data)) {
                continue;
            }
            $vocabulary->{$field} = self::nullableString($data[$field]);
        }

        $vocabulary->type = $vocabulary->type ?: 'word';
        $vocabulary->creation_mode = $vocabulary->creation_mode ?: 'manual';
        if ($vocabulary->level !== null) {
            $vocabulary->level = strtoupper($vocabulary->level);
        }

        foreach (Vocabulary::LIST_FIELDS as $field) {
            if (array_key_exists($field, $data) || !$vocabulary->exists) {
                $vocabulary->{$field} = self::stringList($data[$field] ?? []);
            }
        }

        $this->applyStatus($vocabulary, $data['status'] ?? ($vocabulary->status ?: 'draft'));
    }

    private function applyStatus(Vocabulary $vocabulary, ?string $status): void
    {
        $status = $status ?: 'draft';
        $wasPublished = $vocabulary->exists && $vocabulary->getOriginal('status') === 'published';

        $vocabulary->status = $status;

        if ($status === 'published') {
            if (!$wasPublished || $vocabulary->published_at === null) {
                $vocabulary->published_at = now();
            }
        } else {
            $vocabulary->published_at = null;
        }
    }

    /**
     * Example sync: items with an id that belongs to this vocabulary are updated,
     * other items are created (a foreign/unknown id is ignored and the item is
     * created as new, so another vocabulary's examples are never touched), and
     * existing examples that are not present are deleted. Must run in a transaction.
     */
    private function syncExamples(Vocabulary $vocabulary, array $items): void
    {
        $existing = $vocabulary->examples()->get()->keyBy('id');
        $keptIds = [];
        $position = 0;

        foreach ($items as $item) {
            if (!is_array($item)) {
                continue;
            }

            $sentence = self::nullableString($item['sentence'] ?? null);
            if ($sentence === null) {
                continue;
            }

            $attributes = [
                'sentence' => $sentence,
                'translation_vi' => self::nullableString($item['translation_vi'] ?? null),
                'highlight' => self::nullableString($item['highlight'] ?? null),
                'source' => self::nullableString($item['source'] ?? null) ?? 'manual',
                'position' => $position++,
            ];

            $id = isset($item['id']) && is_numeric($item['id']) ? (int) $item['id'] : null;

            if ($id !== null && $existing->has($id) && !in_array($id, $keptIds, true)) {
                $existing->get($id)->fill($attributes)->save();
                $keptIds[] = $id;
                continue;
            }

            $created = $vocabulary->examples()->create($attributes);
            $keptIds[] = $created->id;
        }

        $toDelete = $existing->keys()->diff($keptIds)->all();
        if ($toDelete) {
            VocabularyExample::where('vocabulary_id', $vocabulary->id)->whereIn('id', $toDelete)->delete();
        }

        $vocabulary->unsetRelation('examples');
    }

    private static function nullableString(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }
        if (!is_scalar($value)) {
            return null;
        }
        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }

    private static function stringList(mixed $value): array
    {
        if (!is_array($value)) {
            return [];
        }

        $result = [];
        foreach ($value as $item) {
            $item = self::nullableString($item);
            if ($item !== null && !in_array($item, $result, true)) {
                $result[] = $item;
            }
        }

        return $result;
    }
}
