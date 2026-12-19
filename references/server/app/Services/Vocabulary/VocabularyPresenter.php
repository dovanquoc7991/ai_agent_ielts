<?php

namespace App\Services\Vocabulary;

use App\Models\Vocabulary;
use App\Models\VocabularyExample;
use App\Models\VocabularyUserState;
use Illuminate\Support\Carbon;
use DateTimeInterface;

/**
 * Builds the JSON shapes of the Vocabulary API contract.
 */
class VocabularyPresenter
{
    public static function summary(Vocabulary $vocabulary): array
    {
        $data = [
            'id' => $vocabulary->id,
            'term' => $vocabulary->term,
            'type' => $vocabulary->type,
            'ipa' => $vocabulary->ipa,
            'part_of_speech' => $vocabulary->part_of_speech,
            'definition_en' => $vocabulary->definition_en,
            'meaning_vi' => $vocabulary->meaning_vi,
            'level' => $vocabulary->level,
            'topic' => $vocabulary->topic,
        ];

        foreach (Vocabulary::LIST_FIELDS as $field) {
            $data[$field] = self::stringList($vocabulary->{$field});
        }

        return $data + [
            'usage_note' => $vocabulary->usage_note,
            'creation_mode' => $vocabulary->creation_mode,
            'status' => $vocabulary->status,
            'published_at' => self::date($vocabulary->published_at),
            'created_at' => self::date($vocabulary->created_at),
            'updated_at' => self::date($vocabulary->updated_at),
            'examples_count' => self::examplesCount($vocabulary),
        ];
    }

    public static function detail(Vocabulary $vocabulary): array
    {
        $vocabulary->loadMissing('examples');

        return self::summary($vocabulary) + [
            'examples' => $vocabulary->examples
                ->map(static fn (VocabularyExample $example) => self::example($example))
                ->values()
                ->all(),
        ];
    }

    /**
     * Summary + current user's progress flags. Expects `userStates` to be
     * eager-loaded and constrained to the current user.
     */
    public static function studentSummary(Vocabulary $vocabulary): array
    {
        return self::summary($vocabulary) + self::stateFlags($vocabulary);
    }

    /**
     * Detail + progress flags + per-example `is_favorite`. Expects examples to be
     * loaded with an `is_favorite` withExists attribute.
     */
    public static function studentDetail(Vocabulary $vocabulary, ?int $prevId, ?int $nextId): array
    {
        $examples = $vocabulary->examples
            ->map(static fn (VocabularyExample $example) => self::example($example) + [
                'is_favorite' => (bool) $example->getAttribute('is_favorite'),
            ])
            ->values()
            ->all();

        return self::summary($vocabulary) + self::stateFlags($vocabulary) + [
            'examples' => $examples,
            'prev_id' => $prevId,
            'next_id' => $nextId,
        ];
    }

    public static function example(VocabularyExample $example): array
    {
        return [
            'id' => $example->id,
            'sentence' => $example->sentence,
            'translation_vi' => $example->translation_vi,
            'highlight' => $example->highlight,
            'source' => $example->source,
            'position' => (int) $example->position,
        ];
    }

    public static function state(?VocabularyUserState $state): array
    {
        return [
            'is_learned' => (bool) $state?->is_learned,
            'is_favorite' => (bool) $state?->is_favorite,
        ];
    }

    private static function stateFlags(Vocabulary $vocabulary): array
    {
        $state = $vocabulary->relationLoaded('userStates') ? $vocabulary->userStates->first() : null;

        return self::state($state);
    }

    private static function examplesCount(Vocabulary $vocabulary): int
    {
        $attributes = $vocabulary->getAttributes();
        if (array_key_exists('examples_count', $attributes) && $attributes['examples_count'] !== null) {
            return (int) $attributes['examples_count'];
        }

        if ($vocabulary->relationLoaded('examples')) {
            return $vocabulary->examples->count();
        }

        return $vocabulary->exists ? $vocabulary->examples()->count() : 0;
    }

    private static function stringList(mixed $value): array
    {
        if (!is_array($value)) {
            return [];
        }

        return array_values(array_filter($value, static fn ($item) => is_string($item) && $item !== ''));
    }

    private static function date(?DateTimeInterface $date): ?string
    {
        return $date ? Carbon::instance($date)->toJSON() : null;
    }
}
