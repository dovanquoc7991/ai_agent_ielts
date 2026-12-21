<?php

namespace Database\Seeders;

use App\Enums\IeltsVocabLevel;
use App\Exceptions\ReasonedValidationException;
use App\Models\VocabDeck;
use App\Models\VocabTopic;
use App\Services\Vocabulary\TopicWordService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * The IELTS vocabulary: topics and words of data/ielts_vocabulary.json (three levels per topic).
 *
 * Topics are part of the system. To add one: add it to the JSON file with its Vietnamese name (`name_vi`; the first twelve
 * take theirs from NAMES_VI) and, optionally, its station drawing in frontend/src/features/practice/roadmap/stationScene.ts,
 * then run this seeder again; on a database that is already loaded, call addTopics() from a migration. Safe to repeat: the words of a topic
 * are only written when the topic is new, so the words admins changed or deleted stay that way. To give loaded topics more
 * words, add those to the JSON with a new `source_version` and call extend() from a migration.
 */
class VocabularySeeder extends Seeder
{
    public const NAMES_VI = [
        'education-learning' => 'Giáo dục & Học tập',
        'work-career' => 'Công việc & Sự nghiệp',
        'environment-climate' => 'Môi trường & Khí hậu',
        'health-lifestyle' => 'Sức khỏe & Lối sống',
        'technology-media' => 'Công nghệ & Truyền thông',
        'society-family' => 'Xã hội & Gia đình',
        'government-law' => 'Chính phủ & Pháp luật',
        'economy-consumerism' => 'Kinh tế & Tiêu dùng',
        'cities-housing' => 'Đô thị & Nhà ở',
        'transport-travel' => 'Giao thông & Du lịch',
        'culture-arts' => 'Văn hóa & Nghệ thuật',
        'science-research' => 'Khoa học & Nghiên cứu',
    ];

    public function run(TopicWordService $service): void
    {
        $added = 0;
        foreach ($this->topics() as $i => $t) {
            DB::transaction(function () use ($service, $t, $i, &$added) {
                $topic = VocabTopic::query()->updateOrCreate(['slug' => $t['id']], ['name_en' => $t['name'], 'name_vi' => $t['name_vi'] ?? self::NAMES_VI[$t['id']], 'position' => $i + 1]);
                $new = ! VocabDeck::query()->whereNull('owner_user_id')->where('topic_id', $topic->id)->exists();
                foreach ($t['levels'] as $l) {
                    $level = IeltsVocabLevel::fromLabel($l['name']);
                    $service->deck($topic, $level);
                    foreach ($new ? $l['words'] : [] as $word) {
                        $service->add($topic, $level, $word);
                        $added++;
                    }
                }
            });
        }
        $this->command?->info("IELTS vocabulary: {$added} words added.");
    }

    /**
     * Adds the words of one release (`source_version` in the JSON) to topics that are already loaded, after their other
     * words. For a migration, so that it happens once. Words that exist by now and topics not loaded yet are skipped.
     *
     * @param  list<string>  $slugs
     */
    public function extend(array $slugs, string $sourceVersion): void
    {
        $service = app(TopicWordService::class);
        foreach ($this->topics() as $t) {
            $topic = in_array($t['id'], $slugs, true) ? VocabTopic::query()->where('slug', $t['id'])->first() : null;
            foreach ($topic ? $t['levels'] : [] as $l) {
                foreach ($l['words'] as $word) {
                    if ($word['source_version'] !== $sourceVersion) {
                        continue;
                    }
                    try {
                        $service->add($topic, IeltsVocabLevel::fromLabel($l['name']), $word);
                    } catch (ReasonedValidationException) {
                        // An admin has added this word already; theirs stays.
                    }
                }
            }
        }
    }

    /**
     * Loads topics of the JSON that the database does not have yet, with their three decks and all their words, after the
     * topics that exist. For a migration, so that it happens once. Topics that exist (whatever admins did to them) are left
     * alone, and a word that exists by now in another topic is skipped.
     *
     * @param  list<string>  $slugs
     * @return int the number of words added
     */
    public function addTopics(array $slugs): int
    {
        $service = app(TopicWordService::class);
        $added = 0;
        foreach ($this->topics() as $t) {
            if (! in_array($t['id'], $slugs, true) || VocabTopic::query()->where('slug', $t['id'])->exists()) {
                continue;
            }
            DB::transaction(function () use ($service, $t, &$added) {
                $topic = VocabTopic::query()->create(['slug' => $t['id'], 'name_en' => $t['name'], 'name_vi' => $t['name_vi'] ?? self::NAMES_VI[$t['id']],
                    'position' => (int) VocabTopic::query()->max('position') + 1]);
                foreach ($t['levels'] as $l) {
                    $level = IeltsVocabLevel::fromLabel($l['name']);
                    $service->deck($topic, $level);
                    foreach ($l['words'] as $word) {
                        try {
                            $service->add($topic, $level, $word);
                            $added++;
                        } catch (ReasonedValidationException) {
                            // An admin has added this word to another topic already; theirs stays.
                        }
                    }
                }
            });
        }

        return $added;
    }

    /** @return list<array<string, mixed>> */
    private function topics(): array
    {
        return json_decode((string) file_get_contents(database_path('seeders/data/ielts_vocabulary.json')), true, flags: JSON_THROW_ON_ERROR)['topics'];
    }
}
