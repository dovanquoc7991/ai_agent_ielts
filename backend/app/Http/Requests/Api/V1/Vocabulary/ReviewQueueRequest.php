<?php

namespace App\Http\Requests\Api\V1\Vocabulary;

use Illuminate\Foundation\Http\FormRequest;

/** GET /vocabulary/review/queue?limit=&offset= */
class ReviewQueueRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'limit' => ['sometimes', 'integer', 'min:1', 'max:'.(int) config('vocabulary.daily.max_batch', 50)],
            'offset' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ];
    }
}
