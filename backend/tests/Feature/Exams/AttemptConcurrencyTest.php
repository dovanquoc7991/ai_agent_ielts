<?php

namespace Tests\Feature\Exams;

use App\Enums\ExamMode;
use App\Models\EntitlementUsage;
use App\Models\ExamAttempt;
use App\Models\ExamSet;
use App\Models\ScoringRecord;
use App\Models\User;
use App\Services\Exams\AttemptStartService;
use App\Services\Exams\AttemptStateService;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Real two-connection MySQL tests for the attempt engine (same technique as ConcurrentConfirmationTest).
 *
 * Needs REAL commits visible to a second connection, so the usual wrapping transaction is switched off
 * ($connectionsToTransact = []) and every table the fixtures touch is truncated afterwards. A genuinely parallel
 * request cannot be driven from one PHPUnit process (no pcntl on Windows), so each test interleaves the two
 * connections deterministically: connection B stays inside an open transaction while A acts.
 */
class AttemptConcurrencyTest extends AttemptTestCase
{
    protected $connectionsToTransact = [];

    private const SECOND = 'mysql_second';

    private string $defaultConnection;

    protected function setUp(): void
    {
        parent::setUp();
        $this->defaultConnection = config('database.default');
        config(['database.connections.'.self::SECOND => config('database.connections.'.$this->defaultConnection)]);
    }

    protected function tearDown(): void
    {
        DB::purge(self::SECOND);
        DB::setDefaultConnection($this->defaultConnection);
        Schema::disableForeignKeyConstraints();
        foreach (['attempt_media_plays', 'scoring_records', 'attempt_answers', 'exam_attempts', 'entitlement_usages', 'entitlement_features',
            'user_entitlements', 'question_explanations', 'question_answers', 'questions', 'exam_items', 'exam_parts', 'exam_sections',
            'exam_versions', 'exam_sets', 'question_groups', 'passages', 'media_assets', 'audit_logs', 'users'] as $table) {
            DB::table($table)->truncate();
        }
        Schema::enableForeignKeyConstraints();
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** Runs the callback with connection B as the default connection (models and the DB facade then use B). */
    private function onSecond(callable $work): mixed
    {
        DB::setDefaultConnection(self::SECOND);
        try {
            return $work();
        } finally {
            DB::setDefaultConnection($this->defaultConnection);
        }
    }

    public function test_a_second_start_waits_on_the_user_lock_and_after_the_first_commits_resumes_without_a_second_charge(): void
    {
        $this->makeExam(ExamMode::PART_TEST);
        $user = User::factory()->create();
        $this->grant($user, ['listening'], 1); // exactly one credit: a double charge would be visible as a denial or tests_used 2

        // B: a start in flight (user row locked, attempt inserted, one credit consumed) that has not committed yet.
        DB::connection(self::SECOND)->beginTransaction();
        $this->onSecond(function () use ($user) {
            $set = ExamSet::query()->with('currentVersion')->firstOrFail();
            app(AttemptStartService::class)->start(User::query()->findOrFail($user->id), $set, ExamMode::PART_TEST, 'start-key-bbbb', self::CLIENT_B);
        });

        // A: a parallel start of the same user must block on the user row lock (1 s timeout instead of 50 s here).
        DB::statement('SET SESSION innodb_lock_wait_timeout = 1');
        try {
            app(AttemptStartService::class)->start($user, ExamSet::query()->with('currentVersion')->firstOrFail(), ExamMode::PART_TEST, 'start-key-aaaa', self::CLIENT_A);
            $this->fail('The second start must not get past the user row lock while the first is uncommitted.');
        } catch (QueryException $e) {
            $this->assertStringContainsString('Lock wait timeout', $e->getMessage());
        }

        DB::connection(self::SECOND)->commit();

        // After B committed, A sees B's attempt: resumed, no new attempt, no second charge.
        $res = $this->startAttempt($user, key: 'start-key-aaaa', client: self::CLIENT_A)->assertOk();
        $res->assertJsonPath('meta.resumed', true);
        $this->assertSame(1, ExamAttempt::count());
        $this->assertSame(1, EntitlementUsage::count());
        $this->assertSame(1, $this->used($user));
        $this->assertSame(self::CLIENT_A, ExamAttempt::firstOrFail()->active_client_id);
    }

    public function test_expiry_inside_an_older_transaction_snapshot_still_grades_the_latest_committed_answers(): void
    {
        $this->makeExam(ExamMode::PART_TEST, ['PART_TEST' => ['timer' => ['seconds' => 30]]]);
        $user = $this->student();
        $id = $this->begin($user);

        // B takes its REPEATABLE READ snapshot now (as an in-flight start would before it reaches the expiry).
        $second = DB::connection(self::SECOND);
        $second->beginTransaction();
        $second->table('attempt_answers')->count();

        // A saves an answer and commits after B's snapshot.
        $this->putAnswers($user, $id, [$this->answer(1, 'nine')])->assertOk();

        // The attempt runs out; B expires it from inside its old snapshot.
        $this->travel(60)->seconds();
        $this->onSecond(function () use ($id) {
            $attempt = ExamAttempt::query()->where('public_id', $id)->firstOrFail();
            app(AttemptStateService::class)->expireIfDue($attempt);
        });
        $second->commit();

        $record = ScoringRecord::firstOrFail();
        $this->assertSame(1.0, (float) $record->raw_score, 'the answer committed after the snapshot must be graded');
        $this->assertSame('EXPIRED', $this->attemptModel($id)->status->value);
    }
}
