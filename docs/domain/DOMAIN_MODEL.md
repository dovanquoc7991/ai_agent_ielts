# Domain Model

Status: DRAFT

## Candidate Domain Concepts

### Identity
- User
- User Profile
- User Preference

### Assessment
- Exam
- Test
- Section
- Question
- Answer
- Test Session
- Attempt
- Result

### AI Learning
- AI Assessment
- Feedback
- Transcript
- Assessment Rubric

### Vocabulary
- Vocabulary Item
- Vocabulary Collection
- Flashcard
- Review Record

### Courses
- Course
- Module
- Lesson
- Enrollment
- Lesson Progress

### Monetization
- Plan
- Subscription
- Payment
- Transaction
- Entitlement
- Usage Record

These are candidate concepts, not a finalized database schema.

## Implemented Concepts (Phase 1, verified 2026-11-29)

These concepts exist in code (`backend/app/Models`, `docs/database/SCHEMA.md`). Future domains should reuse them rather than duplicate them.

| Concept | Implementation | Maps to candidate concept |
|---|---|---|
| User (role, status, locale) | `users`, `App\Enums\Role` (CUSTOMER, ADMIN) | User, User Preference (partial) |
| Package, Package Feature, Entitlement Rule | `packages`, `package_features`, `package_entitlement_rules` | Plan |
| Cart, Cart Item | `carts`, `cart_items` | — |
| Order, Order Item (price snapshot) | `orders`, `order_items` | Transaction |
| Payment, Payment Event | `payments`, `payment_events` | Payment |
| Coupon, Coupon Redemption | `coupon_codes`, `coupon_redemptions` | — |
| User Entitlement, Entitlement Feature | `user_entitlements`, `entitlement_features` | Entitlement, Subscription (time-limited, non-recurring) |
| Entitlement Usage | `entitlement_usages` | Usage Record |
| Website Setting, FAQ, Contact Message, Audit Log | `website_settings`, `faqs`, `contact_messages`, `audit_logs` | Platform support |

The Identity (profile and preferences beyond name, phone and locale), Assessment, AI Learning, Vocabulary and Courses concepts are not implemented.

## Guidelines

Architect and Database Engineer must validate relationships, ownership, lifecycle and boundaries before implementation.
