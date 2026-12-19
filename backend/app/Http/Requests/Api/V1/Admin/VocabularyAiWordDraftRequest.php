<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use App\Models\VocabDeck;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use Illuminate\Validation\Rule;

/**
 * Asks the AI for word drafts for an existing topic (`topic_slug`) and/or a free `theme`, or for a pack station (`station`,
 * public id) or a pack (`pack`, public id, with a topic or theme). Nothing is saved.
 */
class VocabularyAiWordDraftRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'topic_slug' => ['required_without_all:theme,station', 'nullable', 'string', 'max:60', Rule::exists('vocab_topics', 'slug')],
            'theme' => ['required_without_all:topic_slug,station', 'nullable', 'string', 'max:200'],
            'station' => ['nullable', 'string', 'size:26', Rule::exists('vocab_decks', 'public_id')],
            'pack' => ['nullable', 'string', 'size:26', Rule::exists('vocab_packs', 'public_id')],
            'count' => ['required', 'integer', 'between:1,30'],
            'level' => ['nullable', 'string', Rule::in(IeltsVocabLevel::labels())],
            'notes' => ['nullable', 'string', 'max:300'],
        ];
    }

    public function topic(): ?VocabTopic
    {
        $slug = $this->validated('topic_slug');

        return $slug ? VocabTopic::query()->where('slug', $slug)->firstOrFail() : null;
    }

    /** The station (an active system station), if one was given. */
    public function station(): ?VocabDeck
    {
        $id = $this->validated('station');

        return $id ? VocabDeck::query()->whereNull('owner_user_id')->whereNotNull('pack_id')->where('public_id', $id)->with(['topic', 'pack.group'])->firstOrFail() : null;
    }

    public function pack(): ?VocabPack
    {
        $id = $this->validated('pack');

        return $id ? VocabPack::query()->with('group')->where('public_id', $id)->firstOrFail() : null;
    }

    public function level(): ?IeltsVocabLevel
    {
        $level = $this->validated('level');

        return $level ? IeltsVocabLevel::fromLabel($level) : null;
    }
}
