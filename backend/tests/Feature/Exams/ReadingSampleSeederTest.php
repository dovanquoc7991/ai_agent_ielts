<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\ExamPart;
use App\Models\ExamSet;
use App\Models\User;
use Database\Seeders\ReadingSampleSeeder;
use Illuminate\Support\Facades\Storage;

/** The Reading sample exam end to end: seeded, listed, played, submitted and scored through the real student API. */
class ReadingSampleSeederTest extends AttemptTestCase
{
    public function test_the_sample_reading_practice_is_served_scored_and_idempotent(): void
    {
        Storage::fake('local');
        User::factory()->admin()->create();
        $this->seed(ReadingSampleSeeder::class);
        $this->seed(ReadingSampleSeeder::class); // idempotent: no second set, no new version
        $this->assertSame(1, ExamSet::where('slug', 'sample-reading-practice')->count());
        $this->assertSame(1, ExamSet::where('slug', 'sample-reading-practice')->firstOrFail()->versions()->count());

        // An older local build ("Passage N" labels) is replaced by a new version once, then left alone.
        ExamPart::query()->update(['label' => 'Passage 1']);
        $this->seed(ReadingSampleSeeder::class);
        $this->seed(ReadingSampleSeeder::class);
        $set = ExamSet::where('slug', 'sample-reading-practice')->firstOrFail();
        $this->assertSame(2, $set->versions()->count());
        $this->assertSame(['Part 1', 'Part 2', 'Part 3'], ExamPart::query()->whereHas('section', fn ($q) => $q->where('exam_version_id', $set->current_version_id))->orderBy('position')->pluck('label')->all());

        $user = $this->student();
        $list = $this->actingAs($user)->getJson('/api/v1/exams?skill=READING')->assertOk();
        $list->assertJsonPath('data.0.slug', 'sample-reading-practice')->assertJsonPath('data.0.question_count', 43)->assertJsonPath('data.0.access.allowed', true);

        $start = $this->startAttempt($user, 'sample-reading-practice', ExamMode::SKILL_TEST)->assertCreated();
        $id = $start->json('data.id');
        $parts = $start->json('data.content.sections.0.parts');
        $this->assertCount(3, $parts);
        $this->assertSame(['Part 1', 'Part 2', 'Part 3'], array_column($parts, 'label'));
        $this->assertGreaterThan(900, str_word_count(strip_tags($parts[2]['passage']['body'])));
        $this->assertStringStartsWith('<p><strong>A</strong> ', $parts[2]['passage']['body']);
        $this->assertStringContainsString('<p><strong>G</strong> ', $parts[2]['passage']['body']);
        $this->assertNull($parts[2]['passage']['audio']);
        foreach (['"correct_answers"', '"explanation"', '"is_correct"', '"accepted_answers"'] as $secret) {
            $this->assertStringNotContainsString($secret, $start->getContent());
        }
        $numbers = [];
        $headings = null;
        foreach ($parts as $part) {
            foreach ($part['items'] as $item) {
                foreach ($item['group']['questions'] as $q) {
                    $numbers[] = $q['number'];
                    if ($item['group']['question_type'] === 'MATCHING_HEADINGS') {
                        $headings[] = $q['payload']['paragraph'];
                    }
                }
            }
        }
        $this->assertSame(range(1, 43), $numbers);
        $this->assertSame(['B', 'C', 'E', 'F'], $headings);

        // Q1 right, Q2 wrong, Q3 right, Q5 right; the rest stay unanswered.
        $byNumber = [];
        foreach ($parts as $part) {
            foreach ($part['items'] as $item) {
                foreach ($item['group']['questions'] as $q) {
                    $byNumber[$q['number']] = $q['id'];
                }
            }
        }
        $put = fn (int $n, string $v) => ['question_id' => $byNumber[$n], 'client_seq' => 1, 'value' => $v];
        $this->actingAs($user)->putJson("/api/v1/attempts/$id/answers", ['client_id' => self::CLIENT_A, 'answers' => [$put(1, 'TRUE'), $put(3, 'NOT GIVEN'), $put(5, 'different'), $put(2, 'TRUE')]])->assertOk();
        $res = $this->submitAttempt($user, $id)->assertOk();
        $res->assertJsonPath('data.score.raw_max', 43)->assertJsonPath('data.score.raw_score', 3);

        $result = $this->actingAs($user)->getJson("/api/v1/attempts/$id/result")->assertOk();
        $first = $result->json('data.review.sections.0.parts.0.items.0.group.questions');
        $this->assertSame([true, false, true, false], array_column(array_column($first, 'result'), 'is_correct'));
    }
}
