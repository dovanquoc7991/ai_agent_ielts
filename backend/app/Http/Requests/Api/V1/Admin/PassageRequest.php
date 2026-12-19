<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\ContentStatus;
use App\Enums\Module;
use App\Enums\Skill;
use Illuminate\Validation\Rule;

/** Create (POST, full) and update (PUT/PATCH, partial) of a bank passage. */
class PassageRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['title', 'source']);
    }

    public function rules(): array
    {
        $req = $this->isMethod('POST') ? 'required' : 'sometimes';

        return [
            'skill' => [$req, Rule::in([Skill::READING->value, Skill::LISTENING->value])],
            'module' => [$req, Rule::enum(Module::class)],
            'title' => [$req, 'string', 'min:1', 'max:190'],
            'body' => ['sometimes', 'nullable', 'string', 'max:200000'],
            'audio_asset_id' => ['sometimes', 'nullable', 'string', 'size:26'],
            'transcript' => ['sometimes', 'nullable', 'string', 'max:200000'],
            'explanation_html' => ['sometimes', 'nullable', 'string', 'max:200000'],
            'status' => ['sometimes', Rule::in([ContentStatus::DRAFT->value, ContentStatus::READY->value])],
            'source' => ['sometimes', 'nullable', 'string', 'max:190'],
            'confirm_original' => ['sometimes', 'boolean'],
        ];
    }
}
