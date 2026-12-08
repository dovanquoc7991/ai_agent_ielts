<?php

namespace Database\Factories;

use App\Enums\VocabDeckStatus;
use App\Models\User;
use App\Models\VocabDeck;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<VocabDeck> */
class VocabDeckFactory extends Factory
{
    protected $model = VocabDeck::class;

    /** System deck by default (no owner). */
    public function definition(): array
    {
        return [
            'owner_user_id' => null,
            'title' => 'Deck '.fake()->unique()->numberBetween(1, 999999),
            'status' => VocabDeckStatus::DRAFT,
            'position' => 0,
        ];
    }

    public function ownedBy(User|int|null $user = null): static
    {
        return $this->state(fn () => [
            'owner_user_id' => $user ?? User::factory(),
            'status' => VocabDeckStatus::PUBLISHED,
        ]);
    }
}
