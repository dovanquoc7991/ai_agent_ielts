<?php

namespace Database\Seeders;

use App\Models\Vocabulary;
use App\Models\VocabularyExample;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Sample published vocabulary. Idempotent: entries are matched by term and
 * examples by position. Run with: php artisan db:seed --class=VocabularySeeder
 */
class VocabularySeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function () {
            foreach ($this->entries() as $entry) {
                $examples = $entry['examples'];
                unset($entry['examples']);

                $vocabulary = Vocabulary::firstOrNew(['term' => $entry['term']]);
                $vocabulary->fill($entry + [
                    'creation_mode' => 'manual',
                    'status' => 'published',
                ]);
                $vocabulary->published_at ??= now();
                $vocabulary->save();

                foreach (array_values($examples) as $position => $example) {
                    VocabularyExample::updateOrCreate(
                        ['vocabulary_id' => $vocabulary->id, 'position' => $position],
                        $example + ['source' => 'manual']
                    );
                }

                VocabularyExample::where('vocabulary_id', $vocabulary->id)
                    ->where('position', '>=', count($examples))
                    ->delete();
            }
        });
    }

    private function entries(): array
    {
        return [
            [
                'term' => 'sustainable',
                'type' => 'word',
                'ipa' => '/səˈsteɪ.nə.bəl/',
                'part_of_speech' => 'adjective',
                'definition_en' => 'Able to continue over a period of time without damaging the environment or using up resources.',
                'meaning_vi' => 'bền vững',
                'level' => 'B2',
                'topic' => 'Environment',
                'synonyms' => ['eco-friendly', 'renewable', 'viable'],
                'antonyms' => ['unsustainable', 'wasteful'],
                'collocations' => ['sustainable development', 'sustainable growth', 'sustainable energy'],
                'related_phrases' => ['sustainability', 'sustain', 'sustainably'],
                'usage_note' => 'Very common in IELTS Writing Task 2 essays about the environment and economic growth.',
                'examples' => [
                    ['sentence' => 'Governments should invest in sustainable energy sources such as wind and solar power.', 'translation_vi' => 'Chính phủ nên đầu tư vào các nguồn năng lượng bền vững như gió và năng lượng mặt trời.', 'highlight' => 'sustainable'],
                    ['sentence' => 'Tourism can only be sustainable if local communities benefit from it.', 'translation_vi' => 'Du lịch chỉ có thể bền vững nếu cộng đồng địa phương được hưởng lợi từ nó.', 'highlight' => 'sustainable'],
                    ['sentence' => 'Many cities are adopting sustainable transport policies.', 'translation_vi' => 'Nhiều thành phố đang áp dụng các chính sách giao thông bền vững.', 'highlight' => 'sustainable'],
                ],
            ],
            [
                'term' => 'alleviate',
                'type' => 'word',
                'ipa' => '/əˈliː.vi.eɪt/',
                'part_of_speech' => 'verb',
                'definition_en' => 'To make something bad, such as pain or a problem, less severe.',
                'meaning_vi' => 'làm giảm bớt, xoa dịu',
                'level' => 'C1',
                'topic' => 'Society',
                'synonyms' => ['ease', 'relieve', 'mitigate'],
                'antonyms' => ['aggravate', 'worsen'],
                'collocations' => ['alleviate poverty', 'alleviate pressure', 'alleviate traffic congestion'],
                'related_phrases' => ['alleviation'],
                'usage_note' => 'A formal verb that works well in Writing Task 2 when proposing solutions.',
                'examples' => [
                    ['sentence' => 'Building more public transport could alleviate traffic congestion in big cities.', 'translation_vi' => 'Xây dựng thêm phương tiện giao thông công cộng có thể làm giảm ùn tắc giao thông ở các thành phố lớn.', 'highlight' => 'alleviate'],
                    ['sentence' => 'The new policy has alleviated some of the pressure on hospitals.', 'translation_vi' => 'Chính sách mới đã làm giảm bớt một phần áp lực lên các bệnh viện.', 'highlight' => 'alleviated'],
                ],
            ],
            [
                'term' => 'a double-edged sword',
                'type' => 'idiom',
                'ipa' => null,
                'part_of_speech' => 'idiom',
                'definition_en' => 'Something that has both advantages and disadvantages.',
                'meaning_vi' => 'con dao hai lưỡi',
                'level' => 'C1',
                'topic' => 'Technology',
                'synonyms' => ['a mixed blessing'],
                'antonyms' => [],
                'collocations' => ['prove to be a double-edged sword'],
                'related_phrases' => ['pros and cons'],
                'usage_note' => 'Useful in Speaking; use sparingly in formal essays.',
                'examples' => [
                    ['sentence' => 'Social media is a double-edged sword for teenagers.', 'translation_vi' => 'Mạng xã hội là con dao hai lưỡi đối với thanh thiếu niên.', 'highlight' => 'a double-edged sword'],
                    ['sentence' => 'Fame can be a double-edged sword.', 'translation_vi' => 'Sự nổi tiếng có thể là con dao hai lưỡi.', 'highlight' => 'a double-edged sword'],
                ],
            ],
            [
                'term' => 'make a contribution',
                'type' => 'collocation',
                'ipa' => null,
                'part_of_speech' => 'verb phrase',
                'definition_en' => 'To give or do something that helps to achieve a result.',
                'meaning_vi' => 'đóng góp',
                'level' => 'B1',
                'topic' => 'Work',
                'synonyms' => ['contribute'],
                'antonyms' => [],
                'collocations' => ['make a significant contribution to', 'make a valuable contribution'],
                'related_phrases' => ['contributor', 'contribution'],
                'usage_note' => 'Learners often say "do a contribution" — the correct verb is "make".',
                'examples' => [
                    ['sentence' => 'Immigrants make a significant contribution to the economy.', 'translation_vi' => 'Người nhập cư có đóng góp đáng kể cho nền kinh tế.', 'highlight' => 'make a significant contribution'],
                    ['sentence' => 'Every member of the team made a contribution to the project.', 'translation_vi' => 'Mọi thành viên trong nhóm đều đã đóng góp cho dự án.', 'highlight' => 'made a contribution'],
                ],
            ],
            [
                'term' => 'take into account',
                'type' => 'phrase',
                'ipa' => null,
                'part_of_speech' => 'phrasal verb',
                'definition_en' => 'To consider something when making a decision or judgement.',
                'meaning_vi' => 'xem xét, tính đến',
                'level' => 'B2',
                'topic' => 'Education',
                'synonyms' => ['consider', 'bear in mind'],
                'antonyms' => ['ignore', 'overlook'],
                'collocations' => ['take something into account', 'take into account the fact that'],
                'related_phrases' => ['take into consideration'],
                'usage_note' => 'The object can go in the middle: "take students\' needs into account".',
                'examples' => [
                    ['sentence' => 'Teachers should take into account the different learning styles of their students.', 'translation_vi' => 'Giáo viên nên tính đến những phong cách học tập khác nhau của học sinh.', 'highlight' => 'take into account'],
                    ['sentence' => 'When the costs are taken into account, the plan is not realistic.', 'translation_vi' => 'Khi tính đến chi phí, kế hoạch này không thực tế.', 'highlight' => 'taken into account'],
                    ['sentence' => 'Universities take students\' extracurricular activities into account.', 'translation_vi' => 'Các trường đại học có xem xét đến các hoạt động ngoại khóa của sinh viên.', 'highlight' => 'take'],
                ],
            ],
        ];
    }
}
