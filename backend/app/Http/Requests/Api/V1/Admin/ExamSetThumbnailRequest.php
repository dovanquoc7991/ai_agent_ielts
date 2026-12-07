<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Services\Exams\ExamAdminService;

/** Exam set cover image upload. Type and dimensions are checked from the file content by ImageSanitizer (PNG/JPEG). */
class ExamSetThumbnailRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'thumbnail' => ['required', 'file', 'max:'.ExamAdminService::THUMBNAIL_MAX_KB],
        ];
    }
}
