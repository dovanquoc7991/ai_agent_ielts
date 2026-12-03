<?php

namespace App\Http\Requests\Api\V1\Exams;

/**
 * Submit: an optional final answer batch. `client_id` is required whenever a batch is sent (the batch is a write and
 * must come from the active client); a plain submit may omit it and is then checked only by ownership.
 */
class SubmitAttemptRequest extends SaveAnswersRequest
{
    public function rules(): array
    {
        return [
            'client_id' => ['required_with:answers', 'nullable', 'string', 'regex:/^[A-Za-z0-9-]{8,36}$/'],
            'answers' => ['sometimes', 'array', 'max:60'],
        ] + $this->itemRules() + $this->positionRules();
    }

    public function clientId(): ?string
    {
        return $this->validated('client_id');
    }
}
