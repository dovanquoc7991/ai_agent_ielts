<?php

namespace Database\Factories;

use App\Enums\UserWordSource;
use App\Enums\UserWordState;
use App\Models\User;
use App\Models\UserWord;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<UserWord> */
class UserWordFactory extends Factory
{
    protected $model = UserWord::class;

    /** Custom word (no bank word) by default. */
    public function definition(): array
    {
        $term = 'term'.fake()->unique()->numberBetween(1, 999999);

        return [
            'user_id' => User::factory(),
            'word_id' => null,
            'term' => $term,
            'term_key' => $term,
            'pos' => '',
            'meaning' => 'A custom meaning.',
            'source' => UserWordSource::MANUAL,
            'state' => UserWordState::NEW,
        ];
    }
}
