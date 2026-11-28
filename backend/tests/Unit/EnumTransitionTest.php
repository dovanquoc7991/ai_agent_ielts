<?php

namespace Tests\Unit;

use App\Enums\EntitlementStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentStatus;
use PHPUnit\Framework\TestCase;

class EnumTransitionTest extends TestCase
{
    public function test_order_transitions(): void
    {
        $this->assertTrue(OrderStatus::PENDING->canTransitionTo(OrderStatus::CONFIRMED));
        $this->assertFalse(OrderStatus::CANCELLED->canTransitionTo(OrderStatus::CONFIRMED));
        $this->assertFalse(OrderStatus::PENDING->canTransitionTo(OrderStatus::REFUNDED));
    }

    public function test_payment_transitions(): void
    {
        $this->assertTrue(PaymentStatus::FAILED->canTransitionTo(PaymentStatus::PENDING));
        $this->assertTrue(PaymentStatus::PAID->canTransitionTo(PaymentStatus::REFUNDED));
        $this->assertFalse(PaymentStatus::REFUNDED->canTransitionTo(PaymentStatus::PAID));
    }

    public function test_entitlement_transitions(): void
    {
        $this->assertTrue(EntitlementStatus::ACTIVE->canTransitionTo(EntitlementStatus::REVOKED));
        $this->assertFalse(EntitlementStatus::REVOKED->canTransitionTo(EntitlementStatus::ACTIVE));
    }
}
