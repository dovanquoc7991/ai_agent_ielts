<?php

namespace App\Http\Requests\Api\V1\Exams;

use App\Enums\Module;
use App\Services\Exams\AttemptStartService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Student catalog filters. Only the scope the attempt engine serves (Listening and Reading: Skill Test, Part Test and Full Mock). */
class ExamCatalogRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kind' => ['sometimes', Rule::in(array_map(fn ($m) => $m->value, AttemptStartService::SUPPORTED_MODES))],
            'skill' => ['sometimes', Rule::in(array_map(fn ($s) => $s->value, AttemptStartService::servedSkills()))],
            'module' => ['sometimes', Rule::in(array_column(Module::cases(), 'value'))],
            'part' => ['sometimes', 'integer', 'between:1,4'], // part tests: only sets with a part labelled "Part N"
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'sort' => ['sometimes', Rule::in(['title', 'newest'])], // default title; newest = first publication, newest first
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:30'],
        ];
    }

    public function perPage(): int
    {
        return min(30, max(1, (int) $this->input('per_page', 12)));
    }

    /** Search term without LIKE wildcards. */
    public function like(): ?string
    {
        $q = trim(str_replace(['%', '_', '\\'], '', (string) $this->input('q', '')));

        return $q === '' ? null : '%'.$q.'%';
    }
}
