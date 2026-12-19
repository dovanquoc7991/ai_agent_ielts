<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\AiApiKeyManager;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AiReadingTestControllerTest extends TestCase
{
    public function test_generated_question_text_does_not_repeat_its_question_number(): void
    {
        $keyManager = $this->mock(AiApiKeyManager::class);
        $keyManager->shouldReceive('getKeys')
            ->once()
            ->with('gemini')
            ->andReturn(['test-key']);
        $keyManager->shouldReceive('getModel')
            ->once()
            ->with('gemini', 'gemini-2.5-flash')
            ->andReturn('gemini-2.5-flash');

        Sanctum::actingAs(new User(['role' => 'admin']));

        $generatedTest = [
            'title' => 'The History of Legal Imports',
            'passage' => 'A sample passage.',
            'explanation' => "Question 4 — Answer: TRUE\nEvidence: \"The round trip lasted two years\" — This directly supports the statement.\n\nQuestion 5 — Answer: FALSE\nEvidence: \"The company accepted legal imports\" — This contradicts the statement.",
            'groups' => [[
                'type' => 'TFNG',
                'instruction' => 'Do the following statements agree with the passage?',
                'questions' => [
                    ['question' => '4 A typical round trip lasted two years.', 'answer' => 'TRUE'],
                    ['question' => '5. The company opposed legal imports.', 'answer' => 'FALSE'],
                ],
            ]],
        ];

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode($generatedTest, JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ]),
        ]);

        $response = $this->postJson('/api/ai/reading/generate', [
            'generation_mode' => 'questions_only',
            'passage' => 'A sample passage.',
            'part_number' => 1,
            'start_question_number' => 4,
            'types' => ['TFNG'],
            'question_counts' => ['TFNG' => 2],
            'difficulty' => 'medium',
        ]);

        $response
            ->assertOk()
            ->assertJsonPath('title', 'The History of Legal Imports')
            ->assertJsonPath('groups.0.questions.0.number', 4)
            ->assertJsonPath('groups.0.questions.0.question', 'A typical round trip lasted two years.')
            ->assertJsonPath('groups.0.questions.1.number', 5)
            ->assertJsonPath('groups.0.questions.1.question', 'The company opposed legal imports.')
            ->assertJsonPath(
                'explanation',
                '<p><strong>Question 4 — Answer: TRUE</strong><br>Evidence: &quot;The round trip lasted two years&quot; — This directly supports the statement.</p>'
                . '<p><strong>Question 5 — Answer: FALSE</strong><br>Evidence: &quot;The company accepted legal imports&quot; — This contradicts the statement.</p>'
            );

        Http::assertSent(static fn ($request) =>
            data_get($request->data(), 'generationConfig.thinkingConfig.thinkingBudget') === 1024
        );
    }
}
