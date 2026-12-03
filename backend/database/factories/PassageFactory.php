<?php

namespace Database\Factories;

use App\Enums\ContentStatus;
use App\Enums\Module;
use App\Enums\Skill;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Passage> */
class PassageFactory extends Factory
{
    protected $model = Passage::class;

    public function definition(): array
    {
        $author = User::factory()->admin();

        return [
            'revision' => 1,
            'skill' => Skill::READING,
            'module' => Module::BOTH,
            'title' => 'The history of tea',
            'body' => '<p>Original sample text written for tests.</p>',
            'status' => ContentStatus::READY,
            'source' => 'Authored by the content team',
            'original_content_confirmed_at' => now(),
            'original_content_confirmed_by' => $author,
            'created_by' => $author,
        ];
    }

    /** A Listening section: audio asset instead of a reading text. */
    public function listening(): static
    {
        return $this->state(fn () => [
            'skill' => Skill::LISTENING,
            'title' => 'Section 1',
            'body' => null,
            'audio_asset_id' => MediaAsset::factory(),
        ]);
    }

    public function draft(): static
    {
        return $this->state(fn () => ['status' => ContentStatus::DRAFT]);
    }

    public function frozen(): static
    {
        return $this->state(fn () => ['frozen_at' => now()]);
    }

    public function unconfirmed(): static
    {
        return $this->state(fn () => ['original_content_confirmed_at' => null, 'original_content_confirmed_by' => null]);
    }
}
