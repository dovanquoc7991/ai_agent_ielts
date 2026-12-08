<?php

namespace Tests\Feature\Schedule;

use App\Models\ExamSet;
use App\Models\User;
use Illuminate\Support\Carbon;
use Tests\Feature\QuestionBank\QuestionBankTestCase;

/** A scheduled exam that becomes visible late must not emit "before" notices whose time passed (ADR-019, DRAFT). */
class ExamPublishScheduleTest extends QuestionBankTestCase
{
    private User $learner;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-10 12:00:00', 'UTC'));
        $this->learner = User::factory()->create(['created_at' => now()->subDays(60)]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** A publishable draft set scheduled long ago for 12:10. */
    private function scheduledDraft(): ExamSet
    {
        $set = $this->publishableSet();
        $set->forceFill(['scheduled_start_at' => '2026-12-10 12:10:00', 'schedule_changed_at' => now()->subDays(5)])->save();

        return $set;
    }

    /** @return list<string> */
    private function triggers(): array
    {
        $out = $this->actingAs($this->learner)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items.*.trigger');
        $this->asAdmin();
        sort($out);

        return $out;
    }

    public function test_first_publish_suppresses_passed_before_notices(): void
    {
        $set = $this->scheduledDraft();

        $this->publish($set)->assertOk();

        $this->assertSame('2026-12-10T12:00:00+00:00', $set->fresh()->schedule_changed_at->toIso8601String());
        $this->assertSame([], $this->triggers());
    }

    public function test_restore_after_archive_suppresses_passed_before_notices(): void
    {
        $set = $this->scheduledDraft();
        Carbon::setTestNow(Carbon::parse('2026-12-09 12:00:00', 'UTC'));
        $this->publish($set)->assertOk();
        $this->postJson(self::BASE."/exam-sets/{$set->public_id}/archive")->assertOk();

        Carbon::setTestNow(Carbon::parse('2026-12-10 12:00:00', 'UTC'));
        $this->postJson(self::BASE."/exam-sets/{$set->public_id}/restore")->assertOk();

        $this->assertSame('2026-12-10T12:00:00+00:00', $set->fresh()->schedule_changed_at->toIso8601String());
        $this->assertSame([], $this->triggers());
    }

    public function test_new_version_of_a_visible_set_keeps_due_notices(): void
    {
        $set = $this->scheduledDraft();
        Carbon::setTestNow(Carbon::parse('2026-12-09 12:00:00', 'UTC'));
        $this->publish($set)->assertOk();
        $stamp = $set->fresh()->schedule_changed_at->toIso8601String();

        Carbon::setTestNow(Carbon::parse('2026-12-10 12:00:00', 'UTC'));
        $this->postJson(self::BASE."/exam-sets/{$set->public_id}/versions")->assertCreated();
        $this->publish($set, 2)->assertOk();

        $this->assertSame($stamp, $set->fresh()->schedule_changed_at->toIso8601String());
        $this->assertSame(['BEFORE_15', 'BEFORE_30'], $this->triggers());
    }

    public function test_publishing_an_unscheduled_set_stamps_nothing(): void
    {
        $set = $this->publishableSet();

        $this->publish($set)->assertOk();

        $this->assertNull($set->fresh()->schedule_changed_at);
    }
}
