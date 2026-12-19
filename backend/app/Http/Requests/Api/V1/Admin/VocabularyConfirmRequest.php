<?php

namespace App\Http\Requests\Api\V1\Admin;

/** An action that needs the admin's confirmation when learners are affected (`confirm`, body or query). */
class VocabularyConfirmRequest extends AdminRequest
{
    public function rules(): array
    {
        return ['confirm' => ['sometimes', 'boolean']];
    }
}
