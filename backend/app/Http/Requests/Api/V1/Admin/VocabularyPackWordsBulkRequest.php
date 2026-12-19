<?php

namespace App\Http\Requests\Api\V1\Admin;

/** Pack-level intake: the words are created or attached and spread over the stations with the append helper. */
class VocabularyPackWordsBulkRequest extends VocabularyStationWordsBulkRequest
{
    public function rules(): array
    {
        return parent::rules() + ['distribute' => ['required', 'accepted']];
    }
}
