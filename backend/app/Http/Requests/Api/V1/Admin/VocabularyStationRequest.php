<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Vocabulary\VocabularyText;
use Illuminate\Validation\Rule;

/**
 * POST: `topic` is the slug of an existing topic, or `{slug, name, name_vi}` of a new one (created and placed).
 * PATCH: pack-level `title` / `title_vi` (null or empty goes back to the topic name) and/or `position` (1-based).
 */
class VocabularyStationRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $topic = $this->input('topic');
        if (is_array($topic)) {
            foreach (['name', 'name_vi'] as $k) {
                if (is_string($topic[$k] ?? null)) {
                    $topic[$k] = VocabularyText::clean($topic[$k]);
                }
            }
            $this->merge(['topic' => $topic]);
        }
        $this->stripTags(['title', 'title_vi']);
    }

    public function rules(): array
    {
        if ($this->isMethod('POST')) {
            return is_array($this->input('topic')) ? [
                'topic' => ['required', 'array'],
                'topic.slug' => ['required', 'string', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/', 'max:60', Rule::unique('vocab_topics', 'slug')],
                'topic.name' => ['required', 'string', 'max:80', Rule::unique('vocab_topics', 'name_en')],
                'topic.name_vi' => ['required', 'string', 'max:80'],
            ] : ['topic' => ['required', 'string', 'max:60', Rule::exists('vocab_topics', 'slug')]];
        }

        return ['title' => ['nullable', 'string', 'max:120'], 'title_vi' => ['nullable', 'string', 'max:120'], 'position' => ['sometimes', 'integer', 'min:1', 'max:5000']];
    }

    /** @return string|array{slug: string, name: string, name_vi: string} */
    public function topic(): string|array
    {
        return $this->validated('topic');
    }
}
