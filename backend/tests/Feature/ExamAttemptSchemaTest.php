<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Sprint 8 schema checks for the attempt engine (execution side): exam_attempts, attempt_answers,
 * scoring_records and attempt_media_plays. Recording, band-conversion and examiner tables must not exist yet.
 */
class ExamAttemptSchemaTest extends TestCase
{
    use RefreshDatabase;

    private const TABLES = ['exam_attempts', 'attempt_answers', 'scoring_records', 'attempt_media_plays'];

    private int $userId;

    private int $versionId;

    private int $questionId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->userId = User::factory()->create()->id;

        $setId = $this->insert('exam_sets', [
            'public_id' => (string) Str::ulid(), 'slug' => 'listening-1', 'title' => 'Listening 1', 'kind' => 'PRACTICE',
            'skill' => 'LISTENING', 'module' => 'ACADEMIC', 'created_by' => $this->userId,
        ]);
        $this->versionId = $this->insert('exam_versions', [
            'exam_set_id' => $setId, 'version' => 1, 'allowed_modes' => json_encode(['PRACTICE', 'PART_TEST']),
        ]);
        $groupId = $this->insert('question_groups', [
            'public_id' => $ulid = (string) Str::ulid(), 'lineage_id' => $ulid, 'revision' => 1, 'skill' => 'LISTENING',
            'module' => 'BOTH', 'question_type' => 'SHORT_ANSWER', 'title' => 'Group',
            'payload' => json_encode(['schema_version' => 1]), 'created_by' => $this->userId,
        ]);
        $this->questionId = $this->question($groupId, 1);
    }

    public function test_tables_and_key_columns_exist(): void
    {
        foreach (self::TABLES as $table) {
            $this->assertTrue(Schema::hasTable($table), "missing table $table");
        }

        $this->assertTrue(Schema::hasColumns('exam_attempts', ['public_id', 'user_id', 'exam_version_id', 'mode',
            'status', 'result_status', 'config_snapshot', 'start_key', 'active_client_id', 'entitlement_id',
            'entitlement_usage_id', 'started_at', 'deadline_at', 'submitted_at', 'expired_at', 'last_activity_at',
            'last_position']));
        $this->assertTrue(Schema::hasColumns('attempt_answers', ['exam_attempt_id', 'question_id', 'answer',
            'client_seq', 'is_flagged', 'answered_at', 'is_correct', 'marks_awarded']));
        $this->assertTrue(Schema::hasColumns('scoring_records', ['public_id', 'exam_attempt_id', 'skill', 'scope',
            'source', 'status', 'supersedes_id', 'raw_score', 'raw_max', 'evaluated_at']));
        $this->assertTrue(Schema::hasColumns('attempt_media_plays', ['exam_attempt_id', 'media_asset_id', 'created_at']));
    }

    public function test_no_answer_key_or_storage_columns_on_attempt_tables(): void
    {
        foreach (self::TABLES as $table) {
            foreach (['correct_answer', 'accepted_answers', 'normalized', 'explanation', 'transcript', 'path', 'disk', 'sha256'] as $column) {
                $this->assertFalse(Schema::hasColumn($table, $column), "$table.$column must not exist");
            }
        }
    }

    public function test_later_sprint_tables_do_not_exist_yet(): void
    {
        foreach (['attempt_sections', 'attempt_events', 'speaking_recordings', 'recording_segments',
            'examiner_feedback', 'band_conversion_tables', 'band_conversion_rows'] as $table) {
            $this->assertFalse(Schema::hasTable($table), "$table belongs to a later sprint or is not required");
        }
        // scoring_records.band was added by the 2026-12-06 plans/bands migration (ADR-018 proposed).
        foreach (['criteria', 'feedback', 'band_table_id', 'rubric_version', 'evaluator_id', 'ai_meta'] as $column) {
            $this->assertFalse(Schema::hasColumn('scoring_records', $column), "scoring_records.$column is Sprint 10/13");
        }
    }

    public function test_foreign_keys_and_delete_actions(): void
    {
        $expected = [
            'exam_attempts' => [
                'user_id' => ['users', 'restrict'],
                'exam_version_id' => ['exam_versions', 'restrict'],
                'entitlement_id' => ['user_entitlements', 'restrict'],
                'entitlement_usage_id' => ['entitlement_usages', 'restrict'],
            ],
            'attempt_answers' => [
                'exam_attempt_id' => ['exam_attempts', 'restrict'],
                'question_id' => ['questions', 'restrict'],
            ],
            'scoring_records' => [
                'exam_attempt_id' => ['exam_attempts', 'restrict'],
                'supersedes_id' => ['scoring_records', 'restrict'],
            ],
            'attempt_media_plays' => [
                'exam_attempt_id' => ['exam_attempts', 'restrict'],
                'media_asset_id' => ['media_assets', 'restrict'],
            ],
        ];

        foreach ($expected as $table => $columns) {
            $actual = [];
            foreach (Schema::getForeignKeys($table) as $fk) {
                $actual[$fk['columns'][0]] = [$fk['foreign_table'], $fk['on_delete']];
            }
            ksort($actual);
            ksort($columns);
            $this->assertSame($columns, $actual, "foreign keys of $table");
        }
    }

    public function test_unique_constraints_and_indexes_are_declared(): void
    {
        $uniques = [
            'exam_attempts' => [['public_id'], ['user_id', 'start_key']],
            'attempt_answers' => [['exam_attempt_id', 'question_id']],
            'scoring_records' => [['public_id'], ['supersedes_id']],
            'attempt_media_plays' => [['exam_attempt_id', 'media_asset_id']],
        ];
        foreach ($uniques as $table => $expected) {
            $actual = collect(Schema::getIndexes($table))->where('unique', true)->where('primary', false)
                ->map(fn ($i) => $i['columns'])->all();
            foreach ($expected as $columns) {
                $this->assertContains($columns, $actual, 'unique('.implode(',', $columns).") on $table");
            }
        }

        $indexes = [
            'exam_attempts' => [['user_id', 'status', 'started_at'], ['status', 'deadline_at']],
            'scoring_records' => [['exam_attempt_id', 'skill', 'status']],
        ];
        foreach ($indexes as $table => $expected) {
            $actual = collect(Schema::getIndexes($table))->map(fn ($i) => $i['columns'])->all();
            foreach ($expected as $columns) {
                $this->assertContains($columns, $actual, 'index('.implode(',', $columns).") on $table");
            }
        }
    }

    public function test_duplicate_start_key_is_rejected_per_user_only(): void
    {
        $this->attempt('key-1');
        $this->assertRejected(fn () => $this->attempt('key-1'));

        $other = User::factory()->create()->id;
        $this->attempt('key-1', $other); // the same key for another user is allowed
        $this->attempt('key-2');

        $this->assertSame(3, DB::table('exam_attempts')->count());
    }

    public function test_attempt_defaults_and_json_round_trip(): void
    {
        $id = $this->attempt('cfg');
        $row = DB::table('exam_attempts')->where('id', $id)->first();

        $this->assertSame('IN_PROGRESS', $row->status);
        $this->assertSame('PENDING', $row->result_status);
        $this->assertNull($row->deadline_at);
        $this->assertSame(['audio' => ['replay' => false]], json_decode($row->config_snapshot, true));

        // The resolved configuration is mandatory.
        $this->assertRejected(fn () => DB::table('exam_attempts')->insert([
            'public_id' => (string) Str::ulid(), 'user_id' => $this->userId, 'exam_version_id' => $this->versionId,
            'mode' => 'PRACTICE', 'start_key' => 'no-config', 'started_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]));
    }

    public function test_one_answer_row_per_question_per_attempt(): void
    {
        $attempt = $this->attempt('ans');
        $id = $this->insert('attempt_answers', [
            'exam_attempt_id' => $attempt, 'question_id' => $this->questionId, 'answer' => json_encode(['text' => 'Paris']),
            'client_seq' => 3, 'answered_at' => now(),
        ]);
        $this->assertRejected(fn () => $this->insert('attempt_answers', ['exam_attempt_id' => $attempt, 'question_id' => $this->questionId]));

        // A second attempt may answer the same question.
        $this->insert('attempt_answers', ['exam_attempt_id' => $this->attempt('ans-2'), 'question_id' => $this->questionId]);

        $row = DB::table('attempt_answers')->where('id', $id)->first();
        $this->assertSame(['text' => 'Paris'], json_decode($row->answer, true));
        $this->assertSame(3, $row->client_seq);
        $this->assertEquals(0, $row->is_flagged);
        $this->assertNull($row->is_correct);

        // Flag-only row: no answer yet.
        $flagOnly = $this->question(DB::table('questions')->where('id', $this->questionId)->value('question_group_id'), 2);
        $flagId = $this->insert('attempt_answers', ['exam_attempt_id' => $attempt, 'question_id' => $flagOnly, 'is_flagged' => true]);
        $this->assertNull(DB::table('attempt_answers')->where('id', $flagId)->value('answer'));
    }

    public function test_audio_can_be_granted_once_per_attempt_and_asset(): void
    {
        $attempt = $this->attempt('audio');
        $asset = $this->insert('media_assets', [
            'public_id' => (string) Str::ulid(), 'kind' => 'AUDIO', 'disk' => 'local', 'path' => 'a/1.mp3',
            'mime_type' => 'audio/mpeg', 'size_bytes' => 10, 'sha256' => str_repeat('a', 64), 'uploaded_by' => $this->userId,
        ]);

        $this->insert('attempt_media_plays', ['exam_attempt_id' => $attempt, 'media_asset_id' => $asset]);
        $this->assertRejected(fn () => $this->insert('attempt_media_plays', ['exam_attempt_id' => $attempt, 'media_asset_id' => $asset]));
        $this->insert('attempt_media_plays', ['exam_attempt_id' => $this->attempt('audio-2'), 'media_asset_id' => $asset]);

        $this->assertRejected(fn () => DB::table('media_assets')->where('id', $asset)->delete());
    }

    public function test_scoring_records_form_a_linear_supersede_chain(): void
    {
        $attempt = $this->attempt('score');
        $first = $this->scoring($attempt, ['status' => 'VERIFIED', 'raw_score' => 31.0, 'raw_max' => 40]);
        $second = $this->scoring($attempt, ['raw_score' => 32.0, 'raw_max' => 40], $first);
        DB::table('scoring_records')->where('id', $first)->update(['status' => 'SUPERSEDED']);

        // A record can be replaced by at most one successor, and the target must exist.
        $this->assertRejected(fn () => $this->scoring($attempt, [], $first));
        $this->assertRejected(fn () => $this->scoring($attempt, [], 999999));
        $this->assertRejected(fn () => $this->scoring($attempt, ['public_id' => DB::table('scoring_records')->where('id', $first)->value('public_id')]));

        $latest = DB::table('scoring_records')->where('exam_attempt_id', $attempt)->where('skill', 'LISTENING')
            ->where('status', '!=', 'SUPERSEDED')->pluck('id')->all();
        $this->assertSame([$second], $latest);
        $this->assertSame('32.0', DB::table('scoring_records')->where('id', $second)->value('raw_score'));
    }

    public function test_history_cannot_be_deleted_while_referenced(): void
    {
        $attempt = $this->attempt('hist');
        $this->insert('attempt_answers', ['exam_attempt_id' => $attempt, 'question_id' => $this->questionId]);
        $record = $this->scoring($attempt, ['status' => 'VERIFIED', 'raw_score' => 10.5, 'raw_max' => 40]);
        $this->scoring($attempt, ['status' => 'VERIFIED'], $record);

        $this->assertRejected(fn () => DB::table('exam_attempts')->where('id', $attempt)->delete());
        $this->assertRejected(fn () => DB::table('questions')->where('id', $this->questionId)->delete());
        $this->assertRejected(fn () => DB::table('exam_versions')->where('id', $this->versionId)->delete());
        $this->assertRejected(fn () => DB::table('users')->where('id', $this->userId)->delete());
        $this->assertRejected(fn () => DB::table('scoring_records')->where('id', $record)->delete());
    }

    public function test_entitlement_and_usage_are_linked_through_the_attempt(): void
    {
        $entitlementId = $this->insert('user_entitlements', [
            'user_id' => $this->userId, 'source' => 'PURCHASE', 'kind' => 'TEST_CREDITS', 'status' => 'ACTIVE',
            'tests_total' => 3, 'tests_used' => 1,
        ]);
        $attemptId = $this->attempt('ent');
        $usageId = DB::table('entitlement_usages')->insertGetId([
            'user_entitlement_id' => $entitlementId, 'user_id' => $this->userId, 'feature_key' => 'listening',
            'usage_type' => 'TEST_CONSUMED', 'quantity' => 1, 'reference_type' => 'exam_attempt',
            'reference_id' => $attemptId, 'idempotency_key' => 'attempt:abc', 'created_at' => now(),
        ]);
        DB::table('exam_attempts')->where('id', $attemptId)->update(['entitlement_id' => $entitlementId, 'entitlement_usage_id' => $usageId]);

        $this->assertRejected(fn () => DB::table('entitlement_usages')->where('id', $usageId)->delete());
        $this->assertRejected(fn () => DB::table('user_entitlements')->where('id', $entitlementId)->delete());
    }

    private function assertRejected(callable $fn): void
    {
        try {
            $fn();
        } catch (QueryException) {
            $this->addToAssertionCount(1);

            return;
        }
        $this->fail('Expected the database to reject the statement.');
    }

    private function insert(string $table, array $values): int
    {
        return DB::table($table)->insertGetId($values + ['created_at' => now(), 'updated_at' => now()]);
    }

    private function question(int $groupId, int $position): int
    {
        return $this->insert('questions', [
            'public_id' => (string) Str::ulid(), 'question_group_id' => $groupId, 'position' => $position,
            'payload' => json_encode(['schema_version' => 1]),
        ]);
    }

    private function attempt(string $startKey, ?int $userId = null): int
    {
        return $this->insert('exam_attempts', [
            'public_id' => (string) Str::ulid(), 'user_id' => $userId ?? $this->userId, 'exam_version_id' => $this->versionId,
            'mode' => 'PRACTICE', 'config_snapshot' => json_encode(['audio' => ['replay' => false]]),
            'start_key' => $startKey, 'started_at' => now(),
        ]);
    }

    private function scoring(int $attemptId, array $values = [], ?int $supersedes = null): int
    {
        return $this->insert('scoring_records', $values + [
            'public_id' => (string) Str::ulid(), 'exam_attempt_id' => $attemptId, 'skill' => 'LISTENING',
            'scope' => 'SKILL', 'source' => 'AUTO', 'status' => 'VERIFIED', 'supersedes_id' => $supersedes,
            'evaluated_at' => now(),
        ]);
    }
}
