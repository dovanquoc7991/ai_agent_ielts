<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\IeltsVocabLevel;
use App\Models\VocabTopic;
use Illuminate\Validation\Rule;

/** Asks the AI for word drafts for an existing topic (`topic_slug`) and/or a free `theme`. */
class VocabularyAiWordDraftRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'topic_slug' => ['required_without:theme', 'nullable', 'string', 'max:60', Rule::exists('vocab_topics', 'slug')],
            'theme' => ['required_without:topic_slug', 'nullable', 'string', 'max:200'],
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

    public function level(): ?IeltsVocabLevel
    {
        $level = $this->validated('level');

        return $level ? IeltsVocabLevel::fromLabel($level) : null;
    }
}
