<?php

namespace Tests\Feature\QuestionBank;

use App\Models\User;
use Tests\Feature\Admin\AdminTestCase;

/** The import endpoints are admin only: guest 401, customer 403, suspended admin 403. */
class ExamImportAuthTest extends AdminTestCase
{
    private const PATHS = ['/api/v1/admin/exam-imports/convert', '/api/v1/admin/exam-imports'];

    public function test_guest_gets_401(): void
    {
        foreach (self::PATHS as $path) {
            $this->postJson($path, ['skill' => 'READING', 'parts' => [[]]])->assertUnauthorized();
        }
    }

    public function test_customer_gets_403(): void
    {
        $this->actingAs(User::factory()->create());
        foreach (self::PATHS as $path) {
            $this->postJson($path, ['skill' => 'READING', 'parts' => [[]]])->assertForbidden();
        }
    }

    public function test_suspended_admin_gets_403(): void
    {
        $this->actingAs(User::factory()->admin()->suspended()->create());
        foreach (self::PATHS as $path) {
            $this->postJson($path, ['skill' => 'READING', 'parts' => [[]]])->assertForbidden();
        }
    }

    public function test_admin_passes_the_gate(): void
    {
        $this->asAdmin();
        $this->postJson(self::PATHS[0], ['skill' => 'READING', 'parts' => [['title' => 'x']]])->assertOk();
    }
}
