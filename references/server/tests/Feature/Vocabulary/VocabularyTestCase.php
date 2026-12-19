<?php

namespace Tests\Feature\Vocabulary;

use App\Models\User;
use App\Models\Vocabulary;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

abstract class VocabularyTestCase extends TestCase
{
    use RefreshDatabase;

    /**
     * Only run the migrations these tests need. Some legacy migrations use
     * MySQL-only statements (ALTER TABLE ... MODIFY) or run out of order, so
     * the full set cannot be applied to the sqlite in-memory test database.
     */
    protected function migrateUsing(): array
    {
        return [
            '--seed' => false,
            '--path' => [
                'database/migrations/0001_01_01_000000_create_users_table.php',
                'database/migrations/2025_06_12_152118_create_personal_access_tokens_table.php',
                'database/migrations/2026_05_23_000002_create_app_settings_table.php',
                'database/migrations/2026_11_30_000001_create_vocabularies_table.php',
                'database/migrations/2026_11_30_000002_create_vocabulary_examples_table.php',
                'database/migrations/2026_11_30_000003_create_vocabulary_user_states_table.php',
                'database/migrations/2026_11_30_000004_create_vocabulary_example_favorites_table.php',
            ],
        ];
    }

    protected function makeUser(string $role = 'user'): User
    {
        return User::factory()->create(['role' => $role]);
    }

    /**
     * Authenticate with a real Sanctum token so the check.token.expiry
     * middleware sees a genuine token with a created_at timestamp.
     */
    protected function actingAsUser(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('test')->plainTextToken);
    }

    protected function makeVocabulary(array $attributes = [], array $sentences = []): Vocabulary
    {
        $status = $attributes['status'] ?? 'published';

        $vocabulary = Vocabulary::create($attributes + [
            'term' => 'term-' . uniqid(),
            'type' => 'word',
            'meaning_vi' => 'nghĩa',
            'status' => $status,
            'published_at' => $status === 'published' ? now() : null,
            'synonyms' => [],
        ]);

        foreach (array_values($sentences) as $position => $sentence) {
            $vocabulary->examples()->create([
                'sentence' => $sentence,
                'translation_vi' => 'Bản dịch ' . $position,
                'highlight' => null,
                'source' => 'manual',
                'position' => $position,
            ]);
        }

        return $vocabulary;
    }
}
