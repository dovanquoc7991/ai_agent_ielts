<?php

namespace Database\Seeders;

use App\Models\VocabTopic;
use Illuminate\Database\Seeder;

/**
 * Vocabulary Track VT-1 (DRAFT): the IELTS topic list. Idempotent (keyed by slug). Not part of DatabaseSeeder
 * (production). The Vietnamese names still need native review before production use.
 */
class VocabularyTopicSeeder extends Seeder
{
    public const TOPICS = [
        'education' => ['Education', 'Giáo dục'],
        'environment' => ['Environment', 'Môi trường'],
        'health' => ['Health', 'Sức khỏe'],
        'technology' => ['Technology', 'Công nghệ'],
        'work-career' => ['Work and career', 'Công việc và sự nghiệp'],
        'travel-tourism' => ['Travel and tourism', 'Du lịch'],
        'society-culture' => ['Society and culture', 'Xã hội và văn hóa'],
        'housing-city' => ['Housing and city life', 'Nhà ở và đời sống đô thị'],
        'science-research' => ['Science and research', 'Khoa học và nghiên cứu'],
        'economy-money' => ['Economy and money', 'Kinh tế và tiền bạc'],
        'food-diet' => ['Food and diet', 'Ẩm thực và chế độ ăn'],
        'media-communication' => ['Media and communication', 'Truyền thông và giao tiếp'],
        'art-leisure' => ['Art and leisure', 'Nghệ thuật và giải trí'],
        'transport' => ['Transport', 'Giao thông'],
    ];

    public function run(): void
    {
        $position = 0;
        foreach (self::TOPICS as $slug => [$en, $vi]) {
            VocabTopic::query()->updateOrCreate(['slug' => $slug], ['name_en' => $en, 'name_vi' => $vi, 'position' => ++$position]);
        }
    }
}
