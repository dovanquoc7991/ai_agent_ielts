<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\MediaKind;
use App\Services\QuestionBank\MediaAssetService;
use Illuminate\Validation\Rule;

/**
 * Upload (POST multipart) and metadata update (PUT/PATCH) of a media asset. The file type itself is detected from
 * the file content in MediaAssetService; here only presence, kind and size are checked.
 */
class MediaRequest extends AdminRequest
{
    protected function prepareForValidation(): void
    {
        $this->stripTags(['source']);
    }

    public function rules(): array
    {
        $meta = [
            'source' => ['sometimes', 'nullable', 'string', 'max:190'],
            'confirm_original' => ['sometimes', 'boolean'],
            'alt_text' => ['sometimes', 'nullable', 'array'],
            'alt_text.en' => ['sometimes', 'nullable', 'string', 'max:255'],
            'alt_text.vi' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
        if (! $this->isMethod('POST')) {
            return $meta;
        }
        $kind = MediaKind::tryFrom((string) $this->input('kind'));

        return $meta + [
            'kind' => ['required', Rule::enum(MediaKind::class)],
            // Size is re-checked in the service with a clearer message; this stops oversized bodies early.
            'file' => ['required', 'file', 'max:'.MediaAssetService::maxKb($kind ?? MediaKind::AUDIO)],
            'duration_ms' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:21600000'],
        ];
    }
}
