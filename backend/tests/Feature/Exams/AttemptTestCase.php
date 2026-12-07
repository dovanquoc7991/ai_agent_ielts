<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Enums\Module;
use App\Enums\PlanTier;
use App\Enums\PublicationStatus;
use App\Enums\QuestionType;
use App\Enums\ScoringMode;
use App\Enums\Skill;
use App\Models\EntitlementFeature;
use App\Models\ExamAttempt;
use App\Models\ExamItem;
use App\Models\ExamPart;
use App\Models\ExamSection;
use App\Models\ExamSet;
use App\Models\ExamVersion;
use App\Models\MediaAsset;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionAnswer;
use App\Models\QuestionExplanation;
use App\Models\QuestionGroup;
use App\Models\User;
use App\Models\UserEntitlement;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Auth\AuthTestCase;

/**
 * Fixtures for the Sprint 8 attempt engine: a published Listening exam covering several question types (completion
 * with variants, choose-two unordered set, single choice, matching, labelled plan), entitlement helpers and thin
 * wrappers over the student API.
 *
 * Question numbers of the fixture: 1-3 completion, 4-5 choose TWO, 6-7 single choice, 8-9 matching, 10-11 plan labels.
 */
abstract class AttemptTestCase extends AuthTestCase
{
    public const CLIENT_A = 'client-aaaaaaaa';

    public const CLIENT_B = 'client-bbbbbbbb';

    /** @var array<int, Question> question number => model */
    protected array $questions = [];

    protected ExamSet $set;

    protected ExamVersion $version;

    protected MediaAsset $audio;

    protected MediaAsset $plan;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local'); // private exam media disk
    }

    // ---------------------------------------------------------------------------------------------------------
    // Fixtures
    // ---------------------------------------------------------------------------------------------------------

    /** @param array<string, mixed> $versionConfig exam_versions.config (keyed by mode) */
    protected function makeExam(ExamMode $kind = ExamMode::PART_TEST, array $versionConfig = [], string $slug = 'listening-test-1', ?int $audioMs = 60000): ExamSet
    {
        $this->audio = MediaAsset::factory()->create(['duration_ms' => $audioMs]);
        Storage::disk('local')->put($this->audio->path, str_repeat('A', 4096));
        $this->plan = MediaAsset::factory()->image()->create();
        Storage::disk('local')->put($this->plan->path, 'PNGDATA');
        $passage = Passage::factory()->listening()->create(['audio_asset_id' => $this->audio->id, 'transcript' => 'SECRET TRANSCRIPT TEXT', 'frozen_at' => now()]);

        $opts = fn (array $labels) => array_map(fn ($l) => ['label' => $l, 'text' => "Option $l"], $labels);
        $groups = [
            $this->group(QuestionType::FORM_COMPLETION, ['schema_version' => 1, 'max_words' => 2], [
                ['payload' => ['prompt' => 'Opens at ____'], 'answers' => ['nine', '9 am']],
                ['payload' => ['prompt' => 'Closed on ____'], 'answers' => ['Mondays']],
                ['payload' => ['prompt' => 'Colour ____'], 'answers' => ['green']],
            ], 1),
            $this->group(QuestionType::MULTIPLE_CHOICE_MULTI, ['schema_version' => 1, 'prompt' => 'Choose TWO.', 'options' => $opts(['A', 'B', 'C', 'D', 'E']), 'select_count' => 2], [
                ['payload' => ['schema_version' => 1], 'answers' => ['A']],
                ['payload' => ['schema_version' => 1], 'answers' => ['C']],
            ], 4, ScoringMode::UNORDERED_SET),
            $this->group(QuestionType::MULTIPLE_CHOICE_SINGLE, ['schema_version' => 1], [
                ['payload' => ['schema_version' => 1, 'prompt' => 'Which first?', 'options' => $opts(['A', 'B', 'C'])], 'answers' => ['B']],
                ['payload' => ['schema_version' => 1, 'prompt' => 'Which last?', 'options' => $opts(['A', 'B', 'C'])], 'answers' => ['C']],
            ], 6),
            $this->group(QuestionType::MATCHING, ['schema_version' => 1, 'options' => $opts(['i', 'ii', 'iii']), 'options_reusable' => false], [
                ['payload' => ['schema_version' => 1, 'prompt' => 'Room A'], 'answers' => ['ii']],
                ['payload' => ['schema_version' => 1, 'prompt' => 'Room B'], 'answers' => ['i']],
            ], 8),
            $this->group(QuestionType::PLAN_MAP_DIAGRAM_LABELLING, ['schema_version' => 1, 'image_asset_id' => $this->plan->public_id, 'max_words' => 2], [
                ['payload' => ['schema_version' => 1, 'marker' => '1', 'prompt' => 'Reception'], 'answers' => ['front desk']],
                ['payload' => ['schema_version' => 1, 'marker' => '2'], 'answers' => ['cafe']],
            ], 10),
        ];

        $this->set = ExamSet::factory()->create([
            'slug' => $slug, 'title' => 'Listening test', 'kind' => $kind, 'skill' => Skill::LISTENING, 'module' => Module::ACADEMIC,
            'status' => PublicationStatus::PUBLISHED,
        ]);
        $this->version = ExamVersion::factory()->create([
            'exam_set_id' => $this->set->id, 'status' => PublicationStatus::PUBLISHED, 'published_at' => now(),
            'allowed_modes' => [$kind->value], 'config' => $versionConfig ?: null, 'content_hash' => hash('sha256', $slug),
        ]);
        $section = ExamSection::factory()->create(['exam_version_id' => $this->version->id, 'skill' => Skill::LISTENING, 'position' => 1, 'title' => 'Listening']);
        $part = ExamPart::factory()->create(['exam_section_id' => $section->id, 'position' => 1, 'label' => 'Part 1', 'passage_id' => $passage->id, 'instruction' => 'Listen and answer.']);
        $n = 1;
        foreach ($groups as $i => $group) {
            $count = $group->questions()->count();
            ExamItem::factory()->create([
                'exam_part_id' => $part->id, 'position' => $i + 1, 'question_group_id' => $group->id,
                'number_start' => $n, 'number_end' => $n + $count - 1,
            ]);
            foreach ($group->questions()->orderBy('position')->get() as $k => $q) {
                $this->questions[$n + $k] = $q;
            }
            $n += $count;
        }
        $this->set->update(['current_version_id' => $this->version->id]);

        return $this->set->fresh();
    }

    /** @param list<array{payload: array, answers: list<string>}> $questions */
    protected function group(QuestionType $type, array $payload, array $questions, int $firstNumber, ScoringMode $mode = ScoringMode::ORDERED): QuestionGroup
    {
        $group = QuestionGroup::factory()->create([
            'skill' => Skill::LISTENING, 'question_type' => $type, 'payload' => $payload, 'scoring_mode' => $mode, 'frozen_at' => now(),
        ]);
        foreach ($questions as $i => $def) {
            $q = Question::factory()->create(['question_group_id' => $group->id, 'position' => $i + 1, 'payload' => $def['payload']]);
            foreach ($def['answers'] as $k => $value) {
                QuestionAnswer::factory()->create([
                    'question_id' => $q->id, 'value' => $value, 'normalized' => Str::lower($value), 'position' => $k + 1, 'is_primary' => $k === 0,
                ]);
            }
            QuestionExplanation::factory()->create(['question_id' => $q->id, 'body' => ['en' => "EXPLAIN-$firstNumber-$i"]]);
        }

        return $group;
    }

    // ---------------------------------------------------------------------------------------------------------
    // Entitlements
    // ---------------------------------------------------------------------------------------------------------

    /** @param list<string> $features empty = covers everything (no feature rows) */
    protected function grant(User $user, array $features = [], ?int $tests = 5, bool $unlimited = false, ?PlanTier $tier = null): UserEntitlement
    {
        $e = UserEntitlement::factory()->create([
            'user_id' => $user->id, 'tests_total' => $unlimited ? null : $tests, 'is_unlimited_tests' => $unlimited, 'tier' => $tier,
        ]);
        foreach ($features as $f) {
            EntitlementFeature::query()->create(['user_entitlement_id' => $e->id, 'feature_key' => $f]);
        }

        return $e;
    }

    protected function used(User $user): int
    {
        return (int) UserEntitlement::query()->where('user_id', $user->id)->sum('tests_used');
    }

    // ---------------------------------------------------------------------------------------------------------
    // API wrappers (acting as $user)
    // ---------------------------------------------------------------------------------------------------------

    protected function startAttempt(User $user, ?string $slug = null, ?ExamMode $mode = null, ?string $key = null, string $client = self::CLIENT_A): TestResponse
    {
        $headers = $key !== null ? ['Idempotency-Key' => $key] : [];

        return $this->actingAs($user)->postJson('/api/v1/exams/'.($slug ?? $this->set->slug).'/attempts', [
            'mode' => ($mode ?? $this->set->kind)->value, 'client_id' => $client,
        ], $headers);
    }

    /** Starts and returns the attempt public id (fails the test when the start does not succeed). */
    protected function begin(User $user, ?string $key = null, string $client = self::CLIENT_A): string
    {
        $res = $this->startAttempt($user, key: $key, client: $client);
        $this->assertContains($res->getStatusCode(), [200, 201], $res->getContent());

        return $res->json('data.id');
    }

    /** @param list<array<string, mixed>> $answers */
    protected function putAnswers(User $user, string $attempt, array $answers, string $client = self::CLIENT_A, array $extra = []): TestResponse
    {
        return $this->actingAs($user)->putJson("/api/v1/attempts/$attempt/answers", ['client_id' => $client, 'answers' => $answers] + $extra);
    }

    protected function answer(int $number, ?string $value, int $seq = 1, ?bool $flagged = null): array
    {
        $item = ['question_id' => $this->questions[$number]->public_id, 'client_seq' => $seq, 'value' => $value];
        if ($flagged !== null) {
            $item['flagged'] = $flagged;
        }

        return $item;
    }

    protected function submitAttempt(User $user, string $attempt, array $body = []): TestResponse
    {
        return $this->actingAs($user)->postJson("/api/v1/attempts/$attempt/submit", $body);
    }

    protected function attemptModel(string $publicId): ExamAttempt
    {
        return ExamAttempt::query()->where('public_id', $publicId)->firstOrFail();
    }

    /** A student on the PREMIUM plan (unlimited monthly quotas, ADR-018), so quota never interferes. */
    protected function student(int $tests = 5): User
    {
        $user = User::factory()->create();
        $this->grant($user, [], $tests, tier: PlanTier::PREMIUM);

        return $user;
    }

    /** All correct answers for the fixture, as a batch. */
    protected function allCorrect(int $seq = 1): array
    {
        return [
            $this->answer(1, 'nine', $seq), $this->answer(2, 'mondays', $seq), $this->answer(3, 'Green', $seq),
            $this->answer(4, 'C', $seq), $this->answer(5, 'A', $seq),
            $this->answer(6, 'B', $seq), $this->answer(7, 'C', $seq),
            $this->answer(8, 'ii', $seq), $this->answer(9, 'i', $seq),
            $this->answer(10, 'Front Desk', $seq), $this->answer(11, 'cafe', $seq),
        ];
    }
}
