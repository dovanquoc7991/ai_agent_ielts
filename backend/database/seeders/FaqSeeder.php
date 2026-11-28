<?php

namespace Database\Seeders;

use App\Models\Faq;
use Illuminate\Database\Seeder;

/**
 * Neutral product-mechanics FAQs only (no prices, refunds, guarantees or score claims).
 * Idempotent by question text; admin edits are never overwritten. Editable by admin later.
 */
class FaqSeeder extends Seeder
{
    public function run(): void
    {
        $rows = [
            ['home', 'Is this a teaching course?', 'No. This platform provides practice access to mock tests. It is not a teaching course.'],
            ['home', 'When does my access start?', 'Access is activated after your payment has been confirmed. An order that is still pending does not grant access.'],
            ['home', 'How does my access work?', 'Purchasing a package gives your account an entitlement. The entitlement defines how many tests you can take, for how long, or both.'],
            ['packages', 'What is a test-quantity package?', 'A test-quantity package gives you a set number of tests. Without a duration, it does not expire.'],
            ['packages', 'What is a time-based package?', 'A time-based package gives you access for a set period, such as a number of days, months or a year.'],
            ['packages', 'What is a hybrid package?', 'A hybrid package combines a test quantity with a duration. Access ends at the earlier of the two: when the tests are used up or when the duration ends.'],
        ];

        foreach ($rows as $i => [$scope, $q, $a]) {
            Faq::firstOrCreate(['question' => $q], ['answer' => $a, 'scope' => $scope, 'sort_order' => ($i + 1) * 10, 'is_active' => true]);
        }
    }
}
