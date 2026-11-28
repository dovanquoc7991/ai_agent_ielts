<?php
// QA-only seeding into the QA database (ielts_qa_s6) (process env points DB_DATABASE at it). Run: php artisan tinker ../e2e/qa-seed.php
use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Package;
use App\Models\Payment;
use App\Models\User;
use App\Models\UserEntitlement;

if (! str_contains((string) config('database.connections.mysql.database'), 'qa_s6')) {
    throw new RuntimeException('Refusing to seed: not the QA temp database');
}

$pk = Package::orderBy('id')->take(3)->get();
$seedFor = function (User $u) use ($pk) {
    $o1 = Order::factory()->paid()->create(['user_id' => $u->id, 'total_amount' => 5900, 'subtotal_amount' => 5900]);
    OrderItem::factory()->create(['order_id' => $o1->id, 'package_id' => $pk[0]->id, 'package_name' => $pk[0]->name, 'unit_price_amount' => 5900, 'line_total_amount' => 5900]);
    Payment::factory()->paid()->create(['order_id' => $o1->id, 'user_id' => $u->id]);
    $o2 = Order::factory()->create(['user_id' => $u->id, 'total_amount' => 12900, 'subtotal_amount' => 12900]);
    OrderItem::factory()->create(['order_id' => $o2->id, 'package_id' => $pk[1]->id, 'package_name' => $pk[1]->name, 'unit_price_amount' => 12900, 'line_total_amount' => 12900]);
    Payment::factory()->create(['order_id' => $o2->id, 'user_id' => $u->id]);
    $o3 = Order::factory()->create(['user_id' => $u->id, 'status' => OrderStatus::CANCELLED, 'cancelled_at' => now(), 'total_amount' => 2900, 'subtotal_amount' => 2900]);
    OrderItem::factory()->create(['order_id' => $o3->id, 'package_id' => $pk[2]->id, 'package_name' => $pk[2]->name, 'unit_price_amount' => 2900, 'line_total_amount' => 2900]);
    Payment::factory()->create(['order_id' => $o3->id, 'user_id' => $u->id, 'status' => PaymentStatus::FAILED]);
    UserEntitlement::factory()->create(['user_id' => $u->id, 'package_id' => $pk[0]->id, 'tests_total' => 20, 'tests_used' => 4, 'expires_at' => now()->addDays(20)]);
    UserEntitlement::factory()->create(['user_id' => $u->id, 'package_id' => $pk[1]->id, 'sequence' => 2, 'is_unlimited_tests' => true, 'tests_total' => null, 'expires_at' => now()->addDays(60)]);
    UserEntitlement::factory()->expired()->create(['user_id' => $u->id, 'package_id' => $pk[2]->id, 'sequence' => 3]);
};

foreach (['qa-demo@example.test', 'bob@example.test'] as $email) {
    $u = User::where('email', $email)->first();
    if ($u && ! Order::where('user_id', $u->id)->exists()) {
        $seedFor($u);
        echo "seeded $email\n";
    }
}
