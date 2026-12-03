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
 * Sprint 7 schema checks for the central question bank and exam management tables.
 * Content side only: attempt, recording and scoring tables must not exist yet.
 */
class QuestionBankSchemaTest extends TestCase
{
    use RefreshDatabase;

    private const TABLES = [
        'media_assets', 'passages', 'question_groups', 'questions', 'question_answers', 'question_explanations',
        'exam_sets', 'exam_versions', 'exam_sections', 'exam_parts', 'exam_items',
    ];

    private int $userId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->userId = User::factory()->create()->id;
    }

    public function test_tables_and_key_columns_exist(): void
    {
        foreach (self::TABLES as $table) {
            $this->assertTrue(Schema::hasTable($table), "missing table $table");
        }

        $this->assertTrue(Schema::hasColumns('media_assets', ['public_id', 'kind', 'disk', 'path', 'mime_type',
            'size_bytes', 'duration_ms', 'sha256', 'status', 'source', 'original_content_confirmed_at',
            'original_content_confirmed_by', 'uploaded_by']));
        $this->assertTrue(Schema::hasColumns('passages', ['public_id', 'lineage_id', 'revision', 'skill', 'module',
            'body', 'audio_asset_id', 'transcript', 'status', 'frozen_at', 'source',
            'original_content_confirmed_at', 'original_content_confirmed_by', 'created_by']));
        $this->assertTrue(Schema::hasColumns('question_groups', ['public_id', 'lineage_id', 'revision', 'skill',
            'module', 'question_type', 'passage_id', 'payload', 'scoring_mode', 'status', 'frozen_at', 'source',
            'original_content_confirmed_at', 'original_content_confirmed_by', 'created_by']));
        $this->assertTrue(Schema::hasColumns('exam_sets', ['public_id', 'slug', 'kind', 'skill', 'module', 'status',
            'current_version_id', 'deleted_at']));
        $this->assertTrue(Schema::hasColumns('exam_versions', ['exam_set_id', 'version', 'status', 'config',
            'allowed_modes', 'published_at', 'published_by', 'content_hash']));
        $this->assertTrue(Schema::hasColumns('exam_items', ['exam_part_id', 'position', 'question_group_id',
            'number_start', 'number_end']));
    }

    public function test_answer_keys_are_not_columns_of_student_facing_tables(): void
    {
        foreach (['questions', 'question_groups', 'passages', 'question_explanations'] as $table) {
            foreach (['value', 'normalized', 'answer', 'answers', 'is_primary'] as $column) {
                $this->assertFalse(Schema::hasColumn($table, $column), "$table.$column would hold key data");
            }
        }
        $this->assertTrue(Schema::hasColumns('question_answers', ['question_id', 'value', 'normalized', 'position', 'is_primary', 'meta']));
    }

    public function test_attempt_and_scoring_tables_are_not_part_of_sprint_7(): void
    {
        // exam_attempts, attempt_answers and scoring_records arrived in Sprint 8 (ExamAttemptSchemaTest).
        foreach (['attempt_sections', 'speaking_recordings', 'recording_segments',
            'examiner_feedback', 'band_conversion_tables', 'band_conversion_rows'] as $table) {
            $this->assertFalse(Schema::hasTable($table), "$table belongs to a later sprint");
        }
    }

    public function test_foreign_keys_and_delete_actions(): void
    {
        $expected = [
            // table => [column => [referenced table, on delete]]
            'media_assets' => ['uploaded_by' => ['users', 'restrict'], 'original_content_confirmed_by' => ['users', 'restrict']],
            'passages' => ['audio_asset_id' => ['media_assets', 'restrict'], 'created_by' => ['users', 'restrict'],
                'original_content_confirmed_by' => ['users', 'restrict']],
            'question_groups' => ['passage_id' => ['passages', 'restrict'], 'created_by' => ['users', 'restrict'],
                'original_content_confirmed_by' => ['users', 'restrict']],
            'questions' => ['question_group_id' => ['question_groups', 'cascade']],
            'question_answers' => ['question_id' => ['questions', 'cascade']],
            'question_explanations' => ['question_id' => ['questions', 'cascade']],
            'exam_sets' => ['current_version_id' => ['exam_versions', 'restrict'], 'created_by' => ['users', 'restrict']],
            'exam_versions' => ['exam_set_id' => ['exam_sets', 'restrict'], 'published_by' => ['users', 'restrict']],
            'exam_sections' => ['exam_version_id' => ['exam_versions', 'cascade']],
            'exam_parts' => ['exam_section_id' => ['exam_sections', 'cascade'], 'passage_id' => ['passages', 'restrict']],
            'exam_items' => ['exam_part_id' => ['exam_parts', 'cascade'], 'question_group_id' => ['question_groups', 'restrict']],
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

    public function test_unique_constraints_are_declared(): void
    {
        $expected = [
            'media_assets' => [['public_id'], ['disk', 'path']],
            'passages' => [['public_id'], ['lineage_id', 'revision']],
            'question_groups' => [['public_id'], ['lineage_id', 'revision']],
            'questions' => [['public_id'], ['question_group_id', 'position']],
            'question_explanations' => [['question_id']],
            'exam_sets' => [['public_id'], ['slug']],
            'exam_versions' => [['exam_set_id', 'version']],
            'exam_sections' => [['exam_version_id', 'position']],
            'exam_parts' => [['exam_section_id', 'position']],
            'exam_items' => [['exam_part_id', 'position']],
        ];

        foreach ($expected as $table => $uniques) {
            $actual = collect(Schema::getIndexes($table))->where('unique', true)->where('primary', false)
                ->map(fn ($i) => $i['columns'])->all();
            foreach ($uniques as $columns) {
                $this->assertContains($columns, $actual, 'unique('.implode(',', $columns).") on $table");
            }
        }
    }

    public function test_duplicate_revisions_slugs_and_positions_are_rejected(): void
    {
        $passage = $this->passage('L1');
        $this->assertRejected(fn () => $this->passage('L1', 1));
        $this->passage('L1', 2); // next revision of the same lineage is allowed

        $group = $this->group($passage);
        $this->assertRejected(fn () => $this->group($passage, ['lineage_id' => $group['lineage_id']]));

        $question = $this->question($group['id'], 1);
        $this->assertRejected(fn () => $this->question($group['id'], 1));
        $this->explanation($question);
        $this->assertRejected(fn () => $this->explanation($question));

        $setId = $this->examSet('mock-1');
        $this->assertRejected(fn () => $this->examSet('mock-1'));

        $versionId = $this->examVersion($setId, 1);
        $this->assertRejected(fn () => $this->examVersion($setId, 1));

        $sectionId = $this->insert('exam_sections', ['exam_version_id' => $versionId, 'skill' => 'READING', 'position' => 1, 'title' => 'Reading']);
        $this->assertRejected(fn () => $this->insert('exam_sections', ['exam_version_id' => $versionId, 'skill' => 'READING', 'position' => 1, 'title' => 'Dup']));

        $partId = $this->insert('exam_parts', ['exam_section_id' => $sectionId, 'position' => 1, 'label' => 'Passage 1', 'passage_id' => $passage['id']]);
        $this->assertRejected(fn () => $this->insert('exam_parts', ['exam_section_id' => $sectionId, 'position' => 1, 'label' => 'Dup']));

        $this->insert('exam_items', ['exam_part_id' => $partId, 'position' => 1, 'question_group_id' => $group['id']]);
        $this->assertRejected(fn () => $this->insert('exam_items', ['exam_part_id' => $partId, 'position' => 1, 'question_group_id' => $group['id']]));
    }

    public function test_one_group_can_be_referenced_by_two_exam_versions_without_copying(): void
    {
        $passage = $this->passage('R1', 1, 'READING');
        $group = $this->group($passage, ['skill' => 'READING']);

        foreach (['full-mock', 'reading-part-test'] as $slug) {
            $setId = $this->examSet($slug);
            $versionId = $this->examVersion($setId, 1);
            $sectionId = $this->insert('exam_sections', ['exam_version_id' => $versionId, 'skill' => 'READING', 'position' => 1, 'title' => 'Reading']);
            $partId = $this->insert('exam_parts', ['exam_section_id' => $sectionId, 'position' => 1, 'label' => 'Passage 1', 'passage_id' => $passage['id']]);
            $this->insert('exam_items', ['exam_part_id' => $partId, 'position' => 1, 'question_group_id' => $group['id'], 'number_start' => 1, 'number_end' => 5]);
        }

        $this->assertSame(1, DB::table('question_groups')->count());
        $this->assertSame(2, DB::table('exam_items')->where('question_group_id', $group['id'])->count());
    }

    public function test_restrict_and_cascade_behaviour(): void
    {
        $passage = $this->passage('R1', 1, 'READING');
        $group = $this->group($passage, ['skill' => 'READING']);
        $questionId = $this->question($group['id'], 1);
        $this->insert('question_answers', ['question_id' => $questionId, 'value' => 'Paris', 'normalized' => 'paris', 'position' => 1, 'is_primary' => true, 'meta' => json_encode(['word_limit' => 2])]);
        $this->explanation($questionId);

        $setId = $this->examSet('s1');
        $versionId = $this->examVersion($setId, 1);
        $sectionId = $this->insert('exam_sections', ['exam_version_id' => $versionId, 'skill' => 'READING', 'position' => 1, 'title' => 'Reading']);
        $partId = $this->insert('exam_parts', ['exam_section_id' => $sectionId, 'position' => 1, 'label' => 'Passage 1', 'passage_id' => $passage['id']]);
        $this->insert('exam_items', ['exam_part_id' => $partId, 'position' => 1, 'question_group_id' => $group['id']]);

        // A group, passage or user referenced elsewhere cannot be deleted.
        $this->assertRejected(fn () => DB::table('question_groups')->where('id', $group['id'])->delete());
        $this->assertRejected(fn () => DB::table('passages')->where('id', $passage['id'])->delete());
        $this->assertRejected(fn () => DB::table('exam_sets')->where('id', $setId)->delete());

        // Circular pointer: the set's current version cannot be deleted while referenced.
        DB::table('exam_sets')->where('id', $setId)->update(['current_version_id' => $versionId]);
        $this->assertRejected(fn () => DB::table('exam_versions')->where('id', $versionId)->delete());
        DB::table('exam_sets')->where('id', $setId)->update(['current_version_id' => null]);

        // Draft composition cascades from its version; keys and explanations cascade from their question.
        DB::table('exam_versions')->where('id', $versionId)->delete();
        $this->assertSame(0, DB::table('exam_items')->count());
        $this->assertSame(0, DB::table('exam_parts')->count());
        $this->assertSame(0, DB::table('exam_sections')->count());

        DB::table('question_groups')->where('id', $group['id'])->delete();
        $this->assertSame(0, DB::table('questions')->count());
        $this->assertSame(0, DB::table('question_answers')->count());
        $this->assertSame(0, DB::table('question_explanations')->count());
    }

    public function test_json_columns_round_trip_and_required_payloads_are_enforced(): void
    {
        $setId = $this->examSet('cfg');
        $versionId = $this->examVersion($setId, 1);
        $row = DB::table('exam_versions')->where('id', $versionId)->first();
        $this->assertSame(['PRACTICE', 'PART_TEST'], json_decode($row->allowed_modes, true));
        $this->assertSame(['PRACTICE' => ['audio' => ['replay' => true]]], json_decode($row->config, true));

        $group = $this->group($this->passage('L9'));
        $this->assertRejected(fn () => DB::table('questions')->insert([
            'public_id' => (string) Str::ulid(), 'question_group_id' => $group['id'], 'position' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]));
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

    /** @return array{id:int, public_id:string, lineage_id:string} */
    private function passage(string $lineage, int $revision = 1, string $skill = 'LISTENING'): array
    {
        $publicId = (string) Str::ulid();
        $id = $this->insert('passages', [
            'public_id' => $publicId, 'lineage_id' => $lineage, 'revision' => $revision, 'skill' => $skill,
            'module' => 'BOTH', 'title' => 'Sample '.$lineage, 'created_by' => $this->userId,
        ]);

        return ['id' => $id, 'public_id' => $publicId, 'lineage_id' => $lineage];
    }

    /** @return array{id:int, lineage_id:string} */
    private function group(array $passage, array $overrides = []): array
    {
        $lineage = $overrides['lineage_id'] ?? (string) Str::ulid();
        $values = $overrides + [
            'public_id' => (string) Str::ulid(), 'lineage_id' => $lineage, 'revision' => 1, 'skill' => 'LISTENING',
            'module' => 'BOTH', 'question_type' => 'SHORT_ANSWER', 'passage_id' => $passage['id'],
            'title' => 'Group', 'payload' => json_encode(['schema_version' => 1]), 'created_by' => $this->userId,
        ];

        return ['id' => $this->insert('question_groups', $values), 'lineage_id' => $lineage];
    }

    private function question(int $groupId, int $position): int
    {
        return $this->insert('questions', [
            'public_id' => (string) Str::ulid(), 'question_group_id' => $groupId, 'position' => $position,
            'payload' => json_encode(['schema_version' => 1]),
        ]);
    }

    private function explanation(int $questionId): int
    {
        return $this->insert('question_explanations', ['question_id' => $questionId, 'body' => json_encode(['en' => 'Because.'])]);
    }

    private function examSet(string $slug): int
    {
        return $this->insert('exam_sets', [
            'public_id' => (string) Str::ulid(), 'slug' => $slug, 'title' => $slug, 'kind' => 'PRACTICE',
            'module' => 'ACADEMIC', 'created_by' => $this->userId,
        ]);
    }

    private function examVersion(int $setId, int $version): int
    {
        return $this->insert('exam_versions', [
            'exam_set_id' => $setId, 'version' => $version,
            'allowed_modes' => json_encode(['PRACTICE', 'PART_TEST']),
            'config' => json_encode(['PRACTICE' => ['audio' => ['replay' => true]]]),
        ]);
    }
}
