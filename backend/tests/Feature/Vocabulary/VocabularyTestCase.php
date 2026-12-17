<?php

namespace Tests\Feature\Vocabulary;

use App\Models\AuditLog;
use App\Models\User;
use App\Models\VocabSense;
use App\Models\VocabTopic;
use App\Models\VocabWord;
use Tests\Feature\Auth\AuthTestCase;

abstract class VocabularyTestCase extends AuthTestCase
{
    protected User $learner;

    protected User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->learner = User::factory()->create(['password' => self::PASSWORD]);
        $this->admin = User::factory()->admin()->create(['password' => self::PASSWORD]);
    }

    protected function topic(string $slug = 'education'): VocabTopic
    {
        return VocabTopic::query()->firstOrCreate(['slug' => $slug], ['name_en' => ucfirst($slug), 'name_vi' => 'Chu de '.$slug, 'position' => 1]);
    }

    /** A complete word with one sense and one topic, PUBLISHED unless $state says otherwise. */
    protected function word(string $headword = 'curriculum', string $status = 'PUBLISHED', array $over = []): VocabWord
    {
        $word = VocabWord::factory()->create($over + [
            'headword' => $headword, 'headword_key' => mb_strtolower($headword), 'pos' => 'noun', 'status' => $status,
        ]);
        VocabSense::factory()->create(['word_id' => $word->id, 'meaning_vi' => 'chuong trinh '.$headword]);
        $word->topics()->attach($this->topic()->id);

        return $word;
    }

    protected function audit(string $action): AuditLog
    {
        $row = AuditLog::query()->where('action', $action)->latest('id')->first();
        $this->assertNotNull($row, "No audit row for {$action}");

        return $row;
    }
}
