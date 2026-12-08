<?php

namespace Database\Factories;

use App\Enums\VocabWordStatus;
use App\Models\VocabWord;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<VocabWord> */
class VocabWordFactory extends Factory
{
    protected $model = VocabWord::class;

    public function definition(): array
    {
        $headword = 'word'.fake()->unique()->numberBetween(1, 999999);

        return [
            'headword' => $headword,
            'headword_key' => $headword,
            'pos' => 'noun',
            'cefr' => 'B2',
            'status' => VocabWordStatus::DRAFT,
            'source' => 'Authored by the content team',
            'licence' => 'Original',
        ];
    }

    public function published(): static
    {
        return $this->state(fn () => ['status' => VocabWordStatus::PUBLISHED]);
    }
}
