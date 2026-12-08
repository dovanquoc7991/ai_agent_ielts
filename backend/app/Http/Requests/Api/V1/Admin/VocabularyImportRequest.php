<?php

namespace App\Http\Requests\Api\V1\Admin;

/** CSV upload for the word bank import: at most 2 MB, csv or txt. Content (UTF-8, header) is checked by the service. */
class VocabularyImportRequest extends AdminRequest
{
    public function rules(): array
    {
        return [
            'file' => ['required', 'file', 'max:2048', 'extensions:csv,txt', 'mimetypes:text/csv,text/plain,application/csv,application/vnd.ms-excel'],
            'dry_run' => ['required', 'in:0,1,true,false'],
        ];
    }

    public function dryRun(): bool
    {
        return $this->boolean('dry_run');
    }
}
