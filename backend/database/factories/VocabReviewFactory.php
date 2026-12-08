<?php

namespace Database\Factories;

use App\Enums\VocabRating;
use App\Enums\VocabReviewSource;
use App\Models\UserWord;
use App\Models\VocabReview;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<VocabReview> */
class VocabReviewFactory extends Factory
{
    protected $model = VocabReview::class;

    public function definition(): array
    {
        $at = now()->startOfSecond();

        return [
            'user_word_id' => UserWord::factory(),
            // Keep the log row on the same learner as its word.
            'user_id' => fn (array $attrs) => UserWord::find($attrs['user_word_id'])->user_id,
            'client_event_id' => (string) Str::ulid(),
            'source' => VocabReviewSource::SRS,
            'rating' => VocabRating::GOOD,
            'box_before' => 0,
            'box_after' => 1,
            'due_after' => $at->copy()->addDay()->toDateString(),
            'day_key' => $at->toDateString(),
            'reviewed_at' => $at,
            'client_reviewed_at' => null,
            'received_at' => $at,
            'latency_ms' => null,
            'applied' => true,
        ];
    }
}
