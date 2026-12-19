<?php

namespace Database\Seeders;

use App\Enums\PackStatus;
use App\Enums\VocabDeckStatus;
use App\Models\VocabDeck;
use App\Models\VocabGroup;
use App\Models\VocabPack;
use App\Models\VocabTopic;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Skeletons of the Conversation and TOEIC packs (docs/architecture/VOCABULARY_GROUPS_AND_PACKS.md section 11): reusable
 * topics and EMPTY stations (system decks with pack_id, topic_id and no words), packs and stations all DRAFT. No words are
 * seeded; admins and the AI draft fill the stations. A pack takes the first N topics of its type's list, so the topics are
 * reused by the bigger packs. Run on its own: `php artisan db:seed --class=VocabularyPackSeeder`. Safe to repeat: rows that
 * exist (and anything admins changed on them) are kept.
 */
class VocabularyPackSeeder extends Seeder
{
    /** Packs per type: [slug, name_en, name_vi, difficulty, target_words, stations]. */
    public const PACKS = [
        'conversation' => [
            ['starter-50', 'Starter 50', 'Khởi động 50', 1, 50, 5],
            ['basic-100', 'Basic 100', 'Cơ bản 100', 1, 100, 8],
            ['basic-200', 'Basic 200', 'Cơ bản 200', 2, 200, 12],
            ['everyday-300', 'Everyday 300', 'Hằng ngày 300', 2, 300, 15],
            ['everyday-500', 'Everyday 500', 'Hằng ngày 500', 3, 500, 20],
            ['common-1000', 'Common 1000', 'Thông dụng 1000', 4, 1000, 30],
        ],
        'toeic' => [
            ['core-200', 'Core 200', 'Cốt lõi 200', 1, 200, 10],
            ['core-500', 'Core 500', 'Cốt lõi 500', 3, 500, 20],
            ['core-1000', 'Core 1000', 'Cốt lõi 1000', 4, 1000, 30],
        ],
    ];

    /** Reusable topics per type: slug => [name_en, name_vi], in the order packs take them. */
    public const TOPICS = [
        'conversation' => [
            'greetings' => ['Greetings and Introductions', 'Chào hỏi & Giới thiệu'],
            'numbers-time' => ['Numbers and Time', 'Số đếm & Thời gian'],
            'family' => ['Family and Friends', 'Gia đình & Bạn bè'],
            'food-drink' => ['Food and Drink', 'Đồ ăn & Thức uống'],
            'shopping' => ['Shopping', 'Mua sắm'],
            'directions' => ['Travel and Directions', 'Du lịch & Chỉ đường'],
            'health-body' => ['Health and Body', 'Sức khỏe & Cơ thể'],
            'home' => ['Home and Furniture', 'Nhà cửa & Đồ đạc'],
            'work-jobs' => ['Work and Jobs', 'Công việc & Nghề nghiệp'],
            'weather' => ['Weather and Seasons', 'Thời tiết & Mùa'],
            'feelings' => ['Feelings and Emotions', 'Cảm xúc'],
            'hobbies' => ['Hobbies and Free Time', 'Sở thích & Thời gian rảnh'],
            'clothes' => ['Clothes and Appearance', 'Quần áo & Ngoại hình'],
            'school' => ['School and Study', 'Trường học & Việc học'],
            'transport' => ['Transport and Vehicles', 'Phương tiện giao thông'],
            'restaurant' => ['At the Restaurant', 'Ở nhà hàng'],
            'phone-internet' => ['Phone and Internet', 'Điện thoại & Internet'],
            'animals-nature' => ['Animals and Nature', 'Động vật & Thiên nhiên'],
            'sports' => ['Sports and Fitness', 'Thể thao & Thể hình'],
            'money-banking' => ['Money and Banking', 'Tiền bạc & Ngân hàng'],
            'city-places' => ['City and Places', 'Thành phố & Địa điểm'],
            'hotel' => ['Hotels and Accommodation', 'Khách sạn & Chỗ ở'],
            'airport' => ['At the Airport', 'Ở sân bay'],
            'doctor' => ['At the Doctor', 'Đi khám bệnh'],
            'celebrations' => ['Celebrations and Holidays', 'Lễ hội & Ngày nghỉ'],
            'music-movies' => ['Music and Movies', 'Âm nhạc & Phim ảnh'],
            'personality' => ['Personality and Character', 'Tính cách'],
            'opinions' => ['Opinions and Agreeing', 'Ý kiến & Đồng tình'],
            'requests' => ['Requests and Apologies', 'Yêu cầu & Xin lỗi'],
            'plans' => ['Plans and Invitations', 'Kế hoạch & Lời mời'],
        ],
        'toeic' => [
            'biz-office' => ['Office and Equipment', 'Văn phòng & Thiết bị'],
            'biz-meetings' => ['Meetings and Schedules', 'Cuộc họp & Lịch trình'],
            'biz-finance' => ['Finance and Banking', 'Tài chính & Ngân hàng'],
            'biz-hr' => ['Hiring and Human Resources', 'Tuyển dụng & Nhân sự'],
            'biz-marketing' => ['Marketing and Sales', 'Marketing & Bán hàng'],
            'biz-travel' => ['Business Travel and Hotels', 'Công tác & Khách sạn'],
            'biz-dining' => ['Dining and Catering', 'Ăn uống & Tiệc'],
            'biz-logistics' => ['Manufacturing and Logistics', 'Sản xuất & Hậu cần'],
            'biz-health' => ['Health and Insurance', 'Sức khỏe & Bảo hiểm'],
            'biz-technology' => ['Technology and IT', 'Công nghệ & CNTT'],
            'biz-property' => ['Real Estate and Housing', 'Bất động sản & Nhà ở'],
            'biz-contracts' => ['Contracts and Legal', 'Hợp đồng & Pháp lý'],
            'biz-customer' => ['Customer Service', 'Dịch vụ khách hàng'],
            'biz-correspondence' => ['Emails and Correspondence', 'Email & Thư từ'],
            'biz-purchasing' => ['Purchasing and Orders', 'Mua hàng & Đặt hàng'],
            'biz-shipping' => ['Shipping and Delivery', 'Vận chuyển & Giao hàng'],
            'biz-advertising' => ['Advertising and Media', 'Quảng cáo & Truyền thông'],
            'biz-management' => ['Management and Leadership', 'Quản lý & Lãnh đạo'],
            'biz-training' => ['Training and Development', 'Đào tạo & Phát triển'],
            'biz-events' => ['Conferences and Events', 'Hội nghị & Sự kiện'],
            'biz-accounting' => ['Accounting and Budgets', 'Kế toán & Ngân sách'],
            'biz-retail' => ['Retail and Stores', 'Bán lẻ & Cửa hàng'],
            'biz-maintenance' => ['Maintenance and Repairs', 'Bảo trì & Sửa chữa'],
            'biz-safety' => ['Safety and Regulations', 'An toàn & Quy định'],
            'biz-transport' => ['Commuting and Transportation', 'Đi lại & Giao thông'],
            'biz-entertainment' => ['Entertainment and Leisure', 'Giải trí & Thư giãn'],
            'biz-environment' => ['Environment and Energy', 'Môi trường & Năng lượng'],
            'biz-research' => ['Research and Development', 'Nghiên cứu & Phát triển'],
            'biz-negotiation' => ['Negotiation and Deals', 'Đàm phán & Thỏa thuận'],
            'biz-announcements' => ['Announcements and Notices', 'Thông báo & Thông cáo'],
        ],
    ];

    private const GROUPS = [
        'toeic' => ['TOEIC', 'TOEIC', 'Words for the workplace', 'Từ vựng cho môi trường công sở', 'toeic', 2],
        'conversation' => ['Conversation', 'Giao tiếp', 'Everyday words and phrases', 'Từ vựng và cụm từ hằng ngày', 'talk', 3],
    ];

    /** First topic position of each type, after the IELTS topics and the other type. */
    private const TOPIC_BASE = ['conversation' => 100, 'toeic' => 200];

    public function run(): void
    {
        DB::transaction(function () {
            foreach (self::PACKS as $type => $packs) {
                [$nameEn, $nameVi, $leadEn, $leadVi, $art, $position] = self::GROUPS[$type];
                $group = VocabGroup::query()->firstOrCreate(['slug' => $type], [
                    'name_en' => $nameEn, 'name_vi' => $nameVi, 'lead_en' => $leadEn, 'lead_vi' => $leadVi, 'art' => $art, 'visible' => true, 'position' => $position,
                ]);

                $topics = [];
                $i = 0;
                foreach (self::TOPICS[$type] as $slug => [$topicEn, $topicVi]) {
                    $topics[] = VocabTopic::query()->firstOrCreate(['slug' => $slug], ['name_en' => $topicEn, 'name_vi' => $topicVi, 'position' => self::TOPIC_BASE[$type] + ++$i]);
                }

                foreach ($packs as $p => [$slug, $packEn, $packVi, $difficulty, $target, $stations]) {
                    $pack = VocabPack::query()->firstOrCreate(['group_id' => $group->id, 'slug' => $slug], [
                        'name_en' => $packEn, 'name_vi' => $packVi, 'difficulty' => $difficulty, 'target_words' => $target,
                        'range_label' => "{$target} words", 'status' => PackStatus::DRAFT, 'position' => $p + 1,
                    ]);
                    foreach (array_slice($topics, 0, $stations) as $n => $topic) {
                        VocabDeck::query()->firstOrCreate(
                            ['owner_user_id' => null, 'pack_id' => $pack->id, 'topic_id' => $topic->id],
                            ['title' => $topic->name_en, 'title_vi' => $topic->name_vi, 'status' => VocabDeckStatus::DRAFT, 'position' => $n + 1],
                        );
                    }
                }
            }
        });
        $this->command?->info('Vocabulary pack skeletons ready (DRAFT, no words).');
    }
}
