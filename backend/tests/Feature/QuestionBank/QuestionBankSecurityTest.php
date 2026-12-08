<?php

namespace Tests\Feature\QuestionBank;

use App\Enums\QuestionType;
use App\Http\Resources\Api\V1\Exam\StudentPassageResource;
use App\Http\Resources\Api\V1\Exam\StudentQuestionGroupResource;
use App\Models\EntitlementUsage;
use App\Models\ExamItem;
use App\Models\ExamSet;
use App\Models\Passage;
use App\Models\Question;
use App\Models\QuestionExplanation;
use App\Models\User;
use App\Models\UserEntitlement;
use App\Services\Entitlements\EntitlementService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

class QuestionBankSecurityTest extends QuestionBankTestCase
{
    private const SETS = self::BASE.'/exam-sets';

    /** @return list<array{string, string}> [method, uri] of every Sprint 7 admin route. */
    private function sprintSevenRoutes(): array
    {
        $out = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! preg_match('#^api/v1/admin/(media|passages|question-groups|exam-sets)#', $route->uri())) {
                continue;
            }
            foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                $uri = preg_replace_callback('/\{(\w+)\??\}/', fn ($m) => $m[1] === 'publicId' ? str_repeat('A', 26) : '1', $route->uri());
                $out[] = [$method, '/'.$uri];
                $this->assertContains('role:ADMIN', $route->gatherMiddleware());
                $this->assertContains('auth:sanctum', $route->gatherMiddleware());
            }
        }

        return $out;
    }

    public function test_guests_get_401_and_customers_get_403_on_every_new_endpoint(): void
    {
        $routes = $this->sprintSevenRoutes();
        $this->assertGreaterThanOrEqual(35, count($routes));

        $this->app['auth']->forgetGuards();
        foreach ($routes as [$method, $uri]) {
            Cache::flush();
            $this->json($method, $uri, [])->assertStatus(401);
        }

        $this->actingAs(User::factory()->create());
        foreach ($routes as [$method, $uri]) {
            Cache::flush();
            $this->json($method, $uri, [])->assertStatus(403);
        }
    }

    public function test_a_customer_cannot_reach_real_resources_even_with_valid_ids(): void
    {
        $group = $this->readyGroup();
        $set = $this->publishableSet();
        $this->publish($set)->assertOk();
        $asset = $this->listeningPassage()->audioAsset;

        $this->actingAs(User::factory()->create());
        foreach ([
            ['GET', self::BASE."/question-groups/{$group->public_id}"],
            ['GET', self::SETS."/{$set->public_id}/versions/1/preview?include_keys=1"],
            ['GET', self::BASE."/media/{$asset->public_id}/file"],
            ['POST', self::SETS."/{$set->public_id}/versions/1/archive"],
            ['DELETE', self::BASE."/question-groups/{$group->public_id}"],
        ] as [$method, $uri]) {
            $this->json($method, $uri)->assertForbidden()->assertJsonPath('code', 'forbidden');
        }
        $this->assertModelExists($group);
    }

    public function test_student_resources_never_expose_answer_keys_explanations_or_transcripts(): void
    {
        $passage = Passage::factory()->listening()->create(['transcript' => 'SECRET TRANSCRIPT TEXT']);
        $group = $this->readyGroup(['passage_id' => $passage->id], 2);
        foreach ($group->questions as $q) {
            QuestionExplanation::factory()->create(['question_id' => $q->id, 'body' => ['en' => 'SECRET EXPLANATION', 'vi' => 'GIAI THICH BI MAT']]);
        }
        $group->load('questions', 'passage.audioAsset');

        $queries = [];
        DB::listen(function ($q) use (&$queries) {
            $queries[] = $q->sql;
        });
        $request = Request::create('/');
        $json = json_encode([
            (new StudentQuestionGroupResource($group))->resolve($request),
            (new StudentPassageResource($passage->load('audioAsset')))->resolve($request),
        ]);

        // Neither the key rows nor the explanations are even read.
        foreach ($queries as $sql) {
            $this->assertStringNotContainsString('question_answers', $sql);
            $this->assertStringNotContainsString('question_explanations', $sql);
        }
        foreach (['answer 1', 'answer 2', 'SECRET', 'GIAI THICH', '"answers"', '"normalized"', '"is_primary"', '"transcript"', '"explanation"', '"sha256"', '"path"', '"disk"', 'exam-media'] as $needle) {
            $this->assertStringNotContainsString($needle, $json, "student JSON leaked $needle");
        }
        $this->assertStringContainsString($group->questions->first()->public_id, $json);
    }

    public function test_default_preview_is_student_safe_and_keys_are_opt_in_for_admins(): void
    {
        $passage = Passage::factory()->create();
        $group = $this->readyGroup([], 2);
        QuestionExplanation::factory()->create(['question_id' => $group->questions()->first()->id, 'body' => ['en' => 'SECRET EXPLANATION']]);
        $passage->update(['transcript' => 'SECRET TRANSCRIPT']);
        $set = $this->newSet();
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$group])])->assertOk();
        $url = self::SETS."/{$set->public_id}/versions/1/preview";

        $safe = $this->getJson($url)->assertOk();
        foreach (['answer 1', 'answer 2', 'SECRET', 'is_primary', 'normalized', 'transcript', '"key"'] as $needle) {
            $this->assertStringNotContainsString($needle, $safe->getContent(), "default preview leaked $needle");
        }

        $keys = $this->getJson($url.'?include_keys=1')->assertOk();
        $keys->assertJsonPath('data.sections.0.parts.0.items.0.group.questions.0.key.answers.0.value', 'answer 1')
            ->assertJsonPath('data.sections.0.parts.0.items.0.group.questions.0.key.explanation.en', 'SECRET EXPLANATION')
            ->assertJsonPath('data.sections.0.parts.0.passage.transcript', 'SECRET TRANSCRIPT');
        $this->assertSame('no-store, private', $keys->headers->get('Cache-Control'));
    }

    public function test_preview_creates_no_attempt_or_usage_and_never_touches_the_entitlement_service(): void
    {
        $entitlement = UserEntitlement::factory()->create(['user_id' => $this->admin->id, 'tests_total' => 5]);
        $set = $this->publishableSet();
        $this->publish($set)->assertOk();

        // A strict mock: any call to the entitlement service during preview fails the test.
        $this->mock(EntitlementService::class);
        $usages = EntitlementUsage::count();
        $tables = fn () => [
            DB::table('entitlement_usages')->count(), DB::table('user_entitlements')->sum('tests_used'),
        ];
        $previewAudits = fn () => DB::table('audit_logs')->where('action', 'like', '%preview%')->count();
        $before = $tables();

        foreach (['SKILL_TEST', 'PART_TEST'] as $mode) {
            $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview?mode=$mode")->assertOk();
        }
        $this->assertSame(0, $previewAudits(), 'a student-safe preview is not audited');
        $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview?include_keys=1")->assertOk();

        $this->assertSame($before, $tables());
        $this->assertSame($usages, EntitlementUsage::count());
        $this->assertSame(0, $entitlement->fresh()->tests_used);
        // Preview cannot have written an attempt anywhere (the Sprint 8 table exists but must stay empty).
        $this->assertSame(0, DB::table('exam_attempts')->count());
    }

    public function test_preview_resolves_configuration_per_mode_version_override_and_section_override(): void
    {
        $passage = Passage::factory()->create();
        $set = $this->newSet();
        $sections = $this->readingSections($passage, [$this->readyGroup()]);
        $sections[0]['config'] = ['timer' => ['seconds' => 1200]];
        $this->putVersion($set, [
            'allowed_modes' => ['SKILL_TEST', 'PART_TEST', 'FULL_MOCK'], 'sections' => $sections,
            'config' => ['SKILL_TEST' => ['audio' => ['replay' => true]], 'PART_TEST' => ['timer' => ['scope' => 'section']]],
        ])->assertOk();
        $url = self::SETS."/{$set->public_id}/versions/1/preview";

        $skill = $this->getJson($url.'?mode=SKILL_TEST')->assertOk();
        $skill->assertJsonPath('data.config.audio.replay', true)->assertJsonPath('data.config.feedback.mode', 'after_submit')
            ->assertJsonPath('data.config.timer.scope', 'section')->assertJsonPath('data.config.entitlement.cost', 1)->assertJsonPath('data.sections.0.config.timer.seconds', 1200);

        $part = $this->getJson($url.'?mode=PART_TEST')->assertOk();
        $part->assertJsonPath('data.config.audio.replay', false)->assertJsonPath('data.config.feedback.mode', 'after_submit')
            ->assertJsonPath('data.config.entitlement.cost', 1)->assertJsonPath('data.sections.0.config.timer.scope', 'section');

        $this->getJson($url)->assertOk()->assertJsonPath('data.mode', 'SKILL_TEST'); // defaults to the first allowed mode
        // section timer default comes from config when enforced without seconds
        $this->putVersion($set, ['sections' => $this->readingSections($passage, [$this->readyGroup()])])->assertOk();
        $this->getJson($url.'?mode=FULL_MOCK')->assertOk()->assertJsonPath('data.sections.0.config.timer.seconds', 3600);

        $this->putVersion($set, ['allowed_modes' => ['SKILL_TEST']])->assertOk();
        $this->getJson($url.'?mode=FULL_MOCK')->assertStatus(422)->assertJsonValidationErrors('mode');
        $this->getJson($url.'?mode=BOGUS')->assertStatus(422)->assertJsonValidationErrors('mode');
    }

    public function test_preview_shows_the_numbers_a_draft_would_get_without_saving_them(): void
    {
        $set = $this->newSet();
        $this->putVersion($set, ['sections' => $this->readingSections(Passage::factory()->create(), [$this->readyGroup([], 3), $this->readyGroup([], 2)])])->assertOk();

        $res = $this->getJson(self::SETS."/{$set->public_id}/versions/1/preview")->assertOk();
        $this->assertSame([1, 3, 4, 5], [
            $res->json('data.sections.0.parts.0.items.0.number_start'), $res->json('data.sections.0.parts.0.items.0.number_end'),
            $res->json('data.sections.0.parts.0.items.1.number_start'), $res->json('data.sections.0.parts.0.items.1.number_end'),
        ]);
        $this->assertSame(0, ExamItem::whereNotNull('number_start')->count());
    }

    public function test_question_type_values_fit_the_database_column_and_every_family_has_a_skill(): void
    {
        foreach (QuestionType::cases() as $type) {
            $this->assertLessThanOrEqual(40, strlen($type->value), "{$type->value} exceeds question_groups.question_type string(40)");
            $this->assertNotEmpty($type->skills());
            $this->assertNotEmpty($type->family());
        }
        $this->assertCount(22, QuestionType::cases());
    }

    public function test_every_stored_payload_in_the_bank_is_free_of_answer_keys(): void
    {
        $image = $this->diagramAsset();
        foreach (QuestionType::cases() as $type) {
            $this->postJson(self::BASE.'/question-groups', $this->groupBody($type, $image->public_id))->assertCreated();
        }
        $this->assertGreaterThan(0, Question::count());
        foreach (DB::table('question_groups')->pluck('payload') as $payload) {
            $this->assertDoesNotMatchRegularExpression('/"(answers?|correct|is_correct|solution|normalized)"/i', $payload);
        }
        foreach (DB::table('questions')->pluck('payload') as $payload) {
            $this->assertDoesNotMatchRegularExpression('/"(answers?|correct|is_correct|solution|normalized)"/i', $payload);
        }
        $this->assertSame(0, ExamSet::count());
    }
}
