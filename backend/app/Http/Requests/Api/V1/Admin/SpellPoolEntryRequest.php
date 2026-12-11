<?php

namespace App\Http\Requests\Api\V1\Admin;

use App\Enums\SpellCategory;
use App\Models\SpellPoolEntry;
use App\Services\Spelling\Generators\EmailWebGenerator;
use App\Services\Spelling\Generators\PhoneGenerator;
use App\Services\Spelling\SpokenForms;
use Illuminate\Validation\Rule;

/** Create/update of a lab pool entry. The value format depends on the category; phone formats must stay in fictional ranges. */
class SpellPoolEntryRequest extends AdminRequest
{
    public const KINDS = ['NAME', 'STREET', 'TOWN', 'POSTCODE_PATTERN', 'PHONE_FORMAT', 'EMAIL_DOMAIN'];

    protected function prepareForValidation(): void
    {
        $this->stripTags(['value', 'spoken_hint', 'source', 'licence']);
    }

    public function rules(): array
    {
        $create = $this->isMethod('POST');
        $req = $create ? 'required' : 'sometimes';
        $current = $create ? null : SpellPoolEntry::query()->where('public_id', (string) $this->route('publicId'))->first();
        $category = (string) ($this->input('category') ?? $current?->category->value ?? '');

        $valueRule = match ($category) {
            SpellCategory::POSTCODE_PATTERN->value => ['regex:/^[A9]+(?:[ -][A9]+)*$/'],
            SpellCategory::PHONE_FORMAT->value => ['regex:/^[0-9#]+(?: [0-9#]+)*$/', function ($attr, $value, $fail) {
                if (! PhoneGenerator::formatIsReserved((string) $value)) {
                    $fail('The format must stay inside the ranges reserved for fictional numbers.');
                }
            }],
            SpellCategory::EMAIL_DOMAIN->value => ['regex:/^[A-Za-z0-9.-]+$/', function ($attr, $value, $fail) {
                if (! EmailWebGenerator::isReservedHost((string) $value)) {
                    $fail('The host must be example.com, example.org or example.net (or a subdomain of one).');
                }
            }],
            default => ['regex:/^\p{L}[\p{L}\'’ -]*$/u'],
        };

        return [
            'category' => [$req, 'string', Rule::in(self::KINDS)],
            'value' => [$req, 'string', 'min:1', 'max:120', ...$valueRule,
                Rule::unique('spell_pool_entries', 'value')->where('category', $category)->ignore($current?->id)],
            'locale_tags' => [$req, 'array', 'min:1', 'max:6'],
            'locale_tags.*' => ['string', Rule::in([...SpokenForms::ACCENTS, 'first', 'surname']), 'distinct'],
            'difficulty' => [$req, 'integer', 'min:1', 'max:5'],
            'spoken_hint' => ['sometimes', 'nullable', 'string', 'max:120'],
            'enabled' => ['sometimes', 'boolean'],
            'source' => [$req, 'string', 'min:1', 'max:160'],
            'licence' => [$req, 'string', 'min:1', 'max:80'],
        ];
    }

    /** A NAME entry is either a first name or a surname, never both and never neither. */
    public function after(): array
    {
        return [function ($validator) {
            $category = (string) ($this->input('category') ?? SpellPoolEntry::query()->where('public_id', (string) $this->route('publicId'))->first()?->category->value);
            $tags = $this->input('locale_tags');
            if ($category === 'NAME' && is_array($tags) && count(array_intersect($tags, ['first', 'surname'])) !== 1) {
                $validator->errors()->add('locale_tags', 'A name needs exactly one of the tags first or surname.');
            }
        }];
    }
}
