# Commerce Spec: cart, checkout, payment status, orders (S4-1)

Status: ready for S4-3 (FE). Builds on `tokens.md`, `components.md`, `auth-account.md`, `api-contract.md` (orders/payments/account sections) and the code as of Sprint 3.
Decisions applied: #2 (single currency, minor units), #3 (tax-inclusive, no tax line), #6 (stacking/queue), #8 (quantity rules), #9 (manual + test providers, no real gateway), #10 (verified email before checkout), #11 (account required, guest cart merges), #12 (cancel own Pending order), #13 (coupons), #17 (order detail is the receipt, no PDF).
Copy rules as in `pages-public.md` 1.2: sentence case, no exclamation marks, no invented timings, never invent data. Money is always `formatMoney(amount, currency)` (tabular numerals).

Scope: MVP, basic features first. Everything marked (P2) is optional and may be cut without breaking a flow.

---

## 0. Findings in current code and what changes

1. `FEATURES.cartEnabled` (`features/constants.ts`) is `false`. S4-3 flips it to `true`. It gates `PackageCard purchaseEnabled`, `PurchasePanel` and `StickyPurchaseBar` (`features/packages/DetailParts.tsx`). With it on, delete the "Not open for purchase yet" hint and the `PURCHASE_NOTE_ID` soft-disabled button path. Keep the flag until S4 is released (kill switch).
2. `PackageCard` already has `inCart`, `onAddToCart`, `onBuyNow`, `cartHref="/cart"`. `PurchasePanel` has `onBuyNow/onAddToCart` and shows "Buy now" only in the `bar` variant. Reuse as is; add a `pending?` prop (loading state) to both.
3. `Header` has no cart. Add `CartButton` between `ThemeToggle` and the auth cluster (slot reserved in `auth-account.md` 8). `mmenu` (mobile menu) does not need a cart entry (the icon is always visible in the bar).
4. No routes for `/cart`, `/checkout`, `/orders/:id/confirmation`, `/dashboard/orders/:id`. The Orders table and Overview already link or will link order ids (`auth-account.md` 10.3).
5. `PaymentsPage` already labels `manual` "Bank transfer" and `test` "Test payment" with a warning "Test" badge. Reuse the same label map in `features/commerce/paymentLabels.ts` (one source).
6. Existing UI kit pieces reused: `Button`, `Card`, `Alert`, `Badge`/`StatusChip`, `ScoreChip`, `Modal`/`ConfirmDialog`, `EmptyState`, `ErrorState`, `Skeleton`/`SkeletonRegion`, `Toast`, `FormErrorSummary`, `Checkbox`, `RadioGroup`, `TextField`, `CopyButton`, `RelativeTime`, `Breadcrumb`, `VerifyEmailBanner`/`ResendButton` (auth feature), `useRouteFocus`.
7. API gaps: `api-contract.md` has orders and payments (read) but NO cart, coupon, checkout, payment-methods, cancel or instructions endpoints. Section 14 lists the proposals S4-2 must confirm. `GET /settings/public` never returns bank instructions (private keys), so instructions must come through an authenticated order payload (section 14, Q1).

---

## 1. Goals

1. A guest can add packages to a cart without an account, sign in, and keep the cart (merge).
2. A signed-in, verified user goes cart -> checkout -> placed order in one page and a few clicks.
3. Manual payment is never mistaken for an instant payment: after placing the order the user sees exactly how to pay, what the reference is, and that access activates only after payment is confirmed.
4. The test provider is always labeled and can never look like a real payment.
5. The user can always find their order again, see payment and order status separately, and cancel a pending order.
6. All totals shown are server-computed; the client never calculates money that is submitted.

## 2. Routes

| Path | Page | Guard | Layout | Seo |
|---|---|---|---|---|
| `/cart` | Cart | none (guest cart allowed) | `PublicLayout` | noindex, "Cart" |
| `/checkout` | Checkout | `RequireAuth` (login with `next=/checkout`) | `PublicLayout` | noindex, "Checkout" |
| `/orders/:orderId/confirmation` | Order confirmation | `RequireAuth` | `PublicLayout` | noindex, "Order placed" |
| `/dashboard/orders/:orderId` | Order detail (receipt) | `RequireAuth` | `DashboardLayout customer` (nav item "Orders" stays active) | noindex, "Order {number}" |

All use `canonicalPath={false}`. `:orderId` is the ULID public id. Not-found or foreign order: `ErrorState variant="404"` with title "Order not found", message "This order doesn't exist or isn't on your account.", action "View my orders".

User flow (happy path, manual provider):
```
Package list/detail --Add to cart--> toast "Added to cart." [View cart]
   |--Buy now--> (guest) /login?next=%2Fcheckout  (cart kept)
   v
/cart  (edit qty, coupon)  --Checkout-->  /checkout  (gates: login, verified email, cart valid)
   v  Place order (Idempotency-Key)
/orders/:id/confirmation   status Pending, bank instructions, reference, "access activates after payment is confirmed"
   v  (admin confirms; user may poll or return later)
/dashboard/orders/:id  -> Paid + Confirmed;  /dashboard/packages shows the active package
```

---

## 3. Cart state, guest cart and merge

Source of truth: server cart for signed-in users; `localStorage['cart.v1']` for guests: `{ v: 1, items: [{ package_id, slug, quantity }], updated_at }`. Ids and quantities only; prices are always re-fetched (guests: `usePackage(slug)` per line via `useQueries`, `staleTime` 60s; signed-in: the cart endpoint returns priced lines). Max 20 lines for guests. Corrupt or unknown-version JSON is discarded silently. Cross-tab sync via the `storage` event.

Hook contract (FE, `features/cart/useCart.ts`), identical shape for guest and server:
`{ status: 'loading'|'ready'|'error', lines: CartLine[], count: number (sum of quantities), subtotal, discount, total (Money), coupon: {code, label}|null, isGuest, add(pkg, qty=1), setQuantity(lineId, qty), remove(lineId), undoRemove(), applyCoupon(code), removeCoupon(), refetch() }`.
`CartLine`: `{ id, package: {id, slug, name, type, tests_total, unlimited_tests, validity}, quantity, max_quantity (effective, server computed), unit_price, original_unit_price|null, line_total, available: boolean, price_changed?: {from: Money, to: Money} }`.

Quantity rules (decision #8): the stepper is shown only when `line.max_quantity > 1`. The server returns `max_quantity = 1` for subscriptions (MONTHLY, YEARLY) and HYBRID (assumption, Q6), and `max_quantity_per_order` for TEST_QUANTITY. The client never derives this from `type`. Adding a package already in the cart: quantity packages increment up to the max (cap message below); others are a no-op that shows "Already in your cart."

Merge at login (decision #11): hook point is the `onLoginSuccess` list from `auth-account.md` 4 plus an app-bootstrap check (authenticated and local cart non-empty, covers register and other tabs).
1. `POST /cart/merge { items: [{package_id, quantity}] }`. Semantics requested from BE: per package, result quantity = `min(max, max(server, local))` so a retried merge is idempotent.
2. On 2xx: clear `cart.v1`, refetch server cart, polite toast "Your cart was saved to your account."
3. Adjustments returned by the server (`adjusted[]`, `dropped[]`) produce one info toast (10s): "Some items in your cart changed: {name} was reduced to {n} (the most you can order)." / "{name} is no longer available and was removed."
4. On failure (network, 5xx): keep `cart.v1`, show toast error "We couldn't save your cart to your account. We'll try again." and retry on next load and on window focus (max once per focus). The cart page for the user shows the server cart plus a quiet Alert info "Items from before you logged in are still being added." only while merge is pending.
5. The session-expired modal copy already says "Your cart is saved." (true: server cart persists; guest cart stays in localStorage).

---

## 4. Header cart button and mini cart

### 4.1 `CartButton` (in `Header`, all breakpoints, all users)
Icon button 44x44 (`shopping-cart`, 24px), badge top-right: pill `--primary` bg, `--on-primary` text, `--fs-xs` 700, min 20px, shows `count` (`99+` cap), hidden at 0. Accessible name: `aria-label="Cart, {n} items"` ("Cart, 1 item", "Cart, empty"). Visible focus ring on the button.
Behavior: click (or Enter/Space) opens `MiniCartDrawer`. On `/cart` and `/checkout` it is a plain link to `/cart` (`aria-current="page"` on `/cart`), because the full cart is already the content.
Count change: badge does a 200ms scale 1 to 1.15 to 1 bump (RM: none). Announce via the existing polite header region: "Cart updated, {n} items" (debounced 500ms, only when the count changes through an action, never on initial load).
Loading (signed-in cart fetching, first load): badge area shows nothing (no skeleton, no layout shift: badge is absolutely positioned).

### 4.2 `MiniCartDrawer`
Props: `open`, `onClose`. Implementation: native `<dialog>` modal like `Modal` (focus trap, inert page, Esc, restore focus to the button). Add `placement?: 'center'|'end'` to `Modal` or a thin `Drawer` wrapper (FE choice; fallback if time-boxed: `Modal size="sm"`, which is already a bottom sheet below 640).
Layout: >= 640px right drawer, width `--cart-drawer-w` (400px), full height, solid `--surface`, left border `--border`, `--shadow-lg`; < 640px: bottom sheet (existing Modal behavior), max-height 85dvh.
```
375 (sheet)                         1280 (drawer 400px, right)
+------------------------------+    +------------------------------+
| ---                          |    | Your cart (2)            [x] |
| Your cart (2)            [x] |    |------------------------------|
|------------------------------|    | 20 Tests Pack          [x]   |
| 20 Tests Pack          [x]   |    | 2 x $59.00           $118.00 |
| 2 x $59.00           $118.00 |    | Monthly Plan           [x]   |
| Monthly Plan           [x]   |    | 1 x $29.00            $29.00 |
| 1 x $29.00            $29.00 |    |------------------------------|
|------------------------------|    | Subtotal             $147.00 |
| Subtotal             $147.00 |    | [ Checkout (full)          ] |
| [ Checkout           ]       |    | [ View cart (secondary)    ] |
| [ View cart          ]       |    +------------------------------+
+------------------------------+
```
Lines are read-only (name links to the package, quantity as text "2 x $59.00", the line total right aligned); remove = icon button `x` with `aria-label="Remove {name} from cart"` (44px target). Quantity editing happens on `/cart`. Subtotal only (coupon and discount appear on `/cart` and `/checkout`).
States: loading (2 `Skeleton` rows + subtotal skeleton, `aria-busy`), empty (`EmptyState size="sm"` "Your cart is empty" / "Add a package to get started." / `Button` "Explore packages" to `/packages`, closes drawer), error (`ErrorState inline` + "Try again"), unavailable line (muted line text + error text "No longer available", the Checkout button is replaced by "Review cart" to `/cart`).
"Checkout" for a guest goes to `/login?next=%2Fcheckout` with router-state notice "Log in to continue." (info). It closes the drawer first. Guests see under the buttons: "You'll log in or create an account to place your order."
Heading `h2` "Your cart ({n})" is the dialog title (`aria-labelledby`). Opens with focus on the first remove/link; empty: on the "Explore packages" button.

---

## 5. Cart page (`/cart`)

`h1` "Cart" with a count span: "Cart (2 items)" (`aria-live` NOT on the heading). Breadcrumb not needed. Page container `--container`.

### 5.1 Layout per breakpoint
Mobile 375 (< 640): single column, sticky bottom bar.
```
Cart (2 items)                          h1
[Alert test-mode / merge / price changed, if any]
+- line card ----------------------------+
| [type badge] 20 Tests Pack      (link) |
| $59.00  $79.00(struck)  -25%           |
| Includes 40 tests                      |
| Quantity  [-] 2 [+]   Up to 5          |
|                          Line  $118.00 |
| [x Remove]                             |
+----------------------------------------+
+- line card (subscription: no stepper) -+
| MONTHLY  Monthly Plan                  |
| $29.00           Quantity: 1  $29.00   |
| [x Remove]                             |
+----------------------------------------+
Coupon code?  (disclosure)  [Enter code][Apply]
Summary: Subtotal / Discount / Total
(no inline Checkout button < 640)
~~ sticky bar (64px): Total $147.00 [Checkout] ~~
```
Padding-bottom of the page = `--sticky-bar-h` + safe area so the footer is reachable.
Tablet 768 (640-1023): single column, lines as cards in a row layout (name left; stepper, line total, Remove right), summary card below the lines (full width, max 480 aligned end), inline `Checkout` button, no sticky bar.
```
+-----------------------------------------------------------+
| [badge] 20 Tests Pack            [-] 2 [+]    $118.00     |
| $59.00 $79.00 -25%   Includes 40 tests        [x Remove]  |
+-----------------------------------------------------------+
                         +------------------------------+
                         | Order summary                |
                         | Coupon [____________][Apply] |
                         | Subtotal              $147.00|
                         | Total                 $147.00|
                         | [ Checkout (full)          ] |
                         +------------------------------+
```
Desktop 1280 (>= 1024): 12-col grid: lines span 8, `OrderSummary` card span 4, sticky `top: calc(var(--header-h) + 16px)`, solid `--surface` (never glass). Lines are rows as in tablet. Gap 24px.

### 5.2 `CartLine` (props: `line`, `onQuantity`, `onRemove`, `pending`, `error`)
Anatomy: type `Badge` (`tone accent`, uppercase), name (`h2`, link to `/packages/{slug}`), price group (`role="group"` aria-label "Price: $59.00, was $79.00" as in PackageCard), optional meta "Includes {qty x tests_total} tests" (only when quantity > 1 and limited) and validity (`formatValidity`), stepper or text "Quantity: 1", line total (`--fs-h4`, right), Remove button (`variant="ghost" size="sm"`, `leftIcon x`, visible text "Remove", `aria-label="Remove {name} from cart"`).
States:
- default; pending (line `aria-busy`, stepper and Remove disabled, line total shows "Updating..." muted for max 5s); 
- unavailable (`available:false`): inline `Alert tone="error"` in the line: "This package is no longer available. Remove it to continue." Stepper hidden; Checkout disabled (aria-disabled, describedby the alert).
- price changed (`price_changed`): inline `Alert tone="warning"`: "The price changed from {from} to {to}." No confirmation needed on `/cart` (just informs); the checkout re-confirm (section 7.7) applies.
- stack note (P2, signed-in only, from active entitlements): time-based: "You already have this package. A new one starts when your current package ends." / quantity: "These tests are added to your current package." as `--text-muted` `--fs-sm` with info icon.
- action error: inline `Alert tone="error"` "We couldn't update this item. Try again." and the stepper returns to the last server value.

### 5.3 `QuantityStepper` (props: `value`, `min=1`, `max`, `onChange(n)`, `disabled`, `label` (item name))
`role="group"` `aria-label="Quantity for {name}"`: `[-]` icon button (`aria-label="Decrease quantity"`), numeric `<input type="text" inputmode="numeric" pattern="[0-9]*" aria-label="Quantity">` (width 56px, centered, tabular), `[+]` (`aria-label="Increase quantity"`). 44px controls. Hint text next to/below: "Up to {max} per order" (`--text-muted` `--fs-sm`, associated with the input via `aria-describedby`).
Behavior: `-` disabled (aria-disabled) at min, `+` disabled at max. Typing commits on blur or Enter; value clamped to [min, max]; if the user typed above max the field shows the clamped value and a polite status announces "The most you can order is {max}." (also shown as inline hint text color `--warning` for 4s). Non-numeric is ignored. Changes are debounced 300ms then sent (`PATCH`), last write wins; while pending the totals region has `aria-busy`. Keyboard: ArrowUp/ArrowDown inside the input step by 1. RM: no animation anyway.

### 5.4 Remove and undo
Remove sends immediately and shows toast (polite, 10s) `"{name} removed from cart."` with action "Undo" (re-adds with the previous quantity). Focus moves to the next line's Remove button, else the previous line's, else (cart now empty) the empty-state heading. Guests: same, local.

### 5.5 `CouponForm` (cart summary and checkout)
Separate `<form>` (never nested inside the checkout `<form>`; on `/checkout` it sits in its own section, see 7.3). Signed-in only; guests see the muted line "Log in at checkout to use a coupon code." in place of the control (Q4).
Collapsed by default on mobile: `Button variant="link"` "Have a coupon code?" (`aria-expanded`, `aria-controls`) reveals the field; on >= 640 the field is always visible. Auto-expanded when a coupon is applied or an error exists.
Field: `TextField label="Coupon code"` `name="coupon"` `autoComplete="off"` `autoCapitalize="characters"` `spellCheck={false}` `maxLength=32`, value trimmed and uppercased on submit; `Button variant="secondary" size="md"` "Apply" beside it (below it < 480px, full width). Enter applies.
States:
| State | UI |
|---|---|
| idle | field + Apply (disabled/`aria-disabled` while empty) |
| applying | Apply `loading`, input `readOnly`, `aria-busy` |
| applied | field replaced by a chip row: tag icon, `{CODE}` mono, text "{label}" (e.g. "10% off"), `Button variant="ghost" size="sm"` "Remove" (`aria-label="Remove coupon {CODE}"`); summary shows a "Discount ({CODE})" row with `-{amount}` in `--success` |
| invalid (422 / `coupon_invalid`) | inline error under the field, `aria-invalid`, text "This code isn't valid or has expired." Same text for unknown, expired, inactive and over-limit codes (no code enumeration). Input keeps its value and focus |
| already used (per-user limit, decision #13) | "You've already used this code." |
| throttled 429 | "Too many attempts. Try again in a moment." (uses `Retry-After` pattern of `auth-account.md` 3.2: Apply locked until it passes) |
| network/5xx | "We couldn't check this code. Try again." |
Coupon is cleared automatically if it becomes invalid after a cart change (server returns `coupon: null` plus `coupon_removed_reason`): polite toast "Coupon {CODE} was removed because it no longer applies." Discount never makes the total below zero (server). Live region (section 12): "Coupon {CODE} applied. You save {amount}." / "Coupon removed."

### 5.6 `OrderSummary` (props: `variant: 'cart'|'checkout'|'order'`, `lines?/items`, `subtotal`, `discount`, `coupon?`, `total`, `loading?`, `ctaSlot?`)
Rows (`<dl>`): Subtotal; Discount ({CODE}) only when > 0 (`--success`, minus sign, `visually-hidden` "Discount: "); Total (`--fs-h3`, 700). Footnote `--fs-sm` `--text-muted`: "Prices include tax." on every summary (decision #3, tax-inclusive); hidden if the public `tax_rate` setting is non-null (a future tax mode would need its own design). No tax row is ever computed.
Cart variant footnote under the Checkout button: "You pay by bank transfer. Access activates after your payment is confirmed." shown only when the payment-methods endpoint (public) reports a manual method (else omitted). Guests: "You'll log in or create an account to place your order. Your cart is saved."
Loading: 3 row skeletons; totals region `aria-busy`.

### 5.7 Page states
| State | UI |
|---|---|
| loading | h1 stays; 2 `card` skeletons (height 140) + summary skeleton (`SkeletonRegion label="Loading cart"`) |
| empty | `EmptyState` (h2 level per page, h1 "Cart" remains): "Your cart is empty" / "Add a package to get started." / `Button` "Explore packages" (`/packages`). No summary, no sticky bar |
| error | `ErrorState inline` "We couldn't load your cart" "Try again" (guest local items still render with names only if fetch fails: show the lines with "Price unavailable" and disable Checkout) |
| has lines | as above |
| blocked | any `available:false` line: Checkout `aria-disabled` + `aria-describedby` "Remove unavailable items to continue." |
Test mode: if the payment-methods response contains a test provider, a persistent `Alert tone="warning"` at the top: title "Test mode" body "No real payment is taken in test mode." (see 10).

---

## 6. Package detail and card purchase CTAs (`FEATURES.cartEnabled = true`)

Applies to `PackageCard`, `PurchasePanel variant="card"` and `variant="bar"` (StickyPurchaseBar), and related packages.

| Control | Guest | Signed in (verified or not) |
|---|---|---|
| "Add to cart" (secondary) | adds to local cart; toast "Added to cart." + action "View cart" (polite, 5s); button becomes disabled "In cart" with check + link "Go to cart" | same via server cart |
| "Buy now" (primary) | adds to local cart (if not already) and navigates to `/login?next=%2Fcheckout` with router-state notice "Log in to continue." (info). The Register link on that page keeps `next` | adds to the cart (if not already, existing lines stay) and navigates to `/checkout` |
| In cart already | "Buy now" still goes to checkout; "Add to cart" is replaced by "In cart" (disabled) + "Go to cart" link | same |
Notes:
- Unverified users can add and buy-now; the verification gate is on `/checkout` only (decision #10).
- Buy now never silently removes other cart lines; checkout shows the whole cart so the user sees what they pay for.
- Pending state: pressed button `loading` (label unchanged), the other purchase button `aria-disabled` while the request is in flight (prevents double add). Errors: toast error "Could not add to cart. Try again." (404/409: "This package is no longer available.").
- `StickyPurchaseBar` (< 640): price left, `Buy now` right (existing). "Add to cart" remains in the main price card. Remove the `sticky-bar__hint` "Not open for purchase yet".
- Static trust note under the buttons in the price card (replaces the old purchase note): "Access activates once your payment is confirmed." + link "Refund policy" (`/refund-policy`). No claims about speed or security badges.
- Quantity on detail/card: none (set in cart). If the package is `TEST_QUANTITY` with `max_quantity_per_order > 1`, the card shows muted text "Up to {n} per order".
- Added feedback: the header badge bumps and the live region announces; the drawer does NOT auto-open.
- Already-owned (P2): signed-in with an active entitlement for this package: info line under the price "You already have this package. A new purchase starts when it ends." (time-based) or "Tests are added to your current package." (quantity), purchase stays enabled.

---

## 7. Checkout (`/checkout`)

Single page, one `<form>` for the order submission. No step indicator needed (one page); h2 sections are numbered in the visible text for orientation ("1. Order summary" ... but the numbers are text only, not an `ol`).

### 7.1 Gates (evaluated in this order, each renders in place of or above the form)
1. Auth loading: full-page skeleton (existing `RequireAuth`). Guest: redirect `/login?next=%2Fcheckout` with notice "Log in to continue."; cart persists and merges (section 3).
2. Cart loading: skeleton for summary and lines. Cart empty: `EmptyState` "Your cart is empty" / "Add a package to get started." / "Explore packages". The page `h1` stays "Checkout".
3. Unverified email (`user.email_verified` false AND `email_verification_required_for_checkout` true): non-dismissible `Alert tone="warning"` at the top of the page, `role="status"`, title "Verify your email to place your order", body "We sent a verification link to {email}. Verify it, then come back to this page." Actions: `ResendButton` (cooldown behavior from `auth-account.md` 6.2) and `Button variant="link"` "Open verification page" (`/verify-email`, stores `sessionStorage['post-verify-next']='/checkout'`). The form below stays visible (so the user sees the total) but its submit button is `aria-disabled="true"` with `aria-describedby` pointing at the alert and tooltip-free helper text under the button: "Verify your email to place your order." On window focus the `me` query refetches; when verified the alert unmounts and a polite status says "Email verified. You can place your order now." A server 403 `forbidden` on submit triggers the same gate.
4. Payment methods loading: radio area skeleton. None configured (empty list): inside section 3 an `Alert tone="error"` "No payment method is available right now. Try again later or contact us." with link "Contact us" (`/contact`); submit `aria-disabled`.
5. Unavailable or price-changed lines: see 7.7.

### 7.2 Layout per breakpoint
Mobile 375: one column, order: gates/alerts, section 1 Order summary (collapsible, see below), 2 Coupon, 3 Payment method, 4 Review (account line, terms), submit. Submit button is full width at the end of the form (`size="lg"`); NOT sticky (it needs the terms checkbox visible just above it).
```
Checkout                                          h1
[Alert: verify email (if unverified)]
1. Order summary          [Edit cart]        h2
 +--------------------------------------+
 | 20 Tests Pack  x2             $118.00|
 | Monthly Plan   x1              $29.00|
 | Subtotal                      $147.00|
 | Discount (SAVE10)             -$14.70|
 | Total                         $132.30|
 +--------------------------------------+
2. Coupon code?  [____________] [Apply]
3. Payment method                            h2
 (o) Bank transfer
     Pay by bank transfer. We confirm it manually.
 ( ) Test payment  [Test]      (only if configured)
 [Alert info: manual-payment explainer]
4. Review                                    h2
 Placing order as Ann Lee, ann@example.com
 [x] I agree to the Terms of Service and Refund policy
 [ Place order - $132.30 (full, lg) ]
```
On mobile, section 1 is an open `Accordion` item titled "Order summary ({n} items) - {total}" to save height (default collapsed when more than 2 lines).
Tablet 768: single column, form max-width 640 centered; summary card first (non-collapsed).
Desktop 1280: 12-col, form column span 7 (sections 2, 3, 4), sticky `OrderSummary variant="checkout"` card span 5 (section 1: lines, coupon summary, totals; `top: calc(var(--header-h) + 16px)`, solid `--surface`). The Place order button is inside the form column (end of section 4), and also repeated as a compact total line in the summary (no second button, to avoid two submit controls).
```
1280
| Checkout                                                          |
| [Alert verify email / test mode]                                  |
| +-- form (7/12) ---------------------+ +-- summary (5/12, sticky) -+|
| | 1 Coupon  [_______][Apply]         | | Order summary  Edit cart  ||
| | 2 Payment method  (o) Bank transfer| | 20 Tests Pack x2  $118.00 ||
| |   [Alert: manual explainer]        | | Monthly Plan x1    $29.00 ||
| | 3 Review                           | | Subtotal          $147.00 ||
| |   [x] I agree to Terms and Refund  | | Discount (SAVE10)  -$14.70||
| |   [ Place order - $132.30 ]        | | Total             $132.30 ||
| +------------------------------------+ +---------------------------+|
```

### 7.3 Sections
- Order summary: read-only lines (name, "x{qty}", line total), link "Edit cart" (`/cart`). Price/availability alerts per line (same as 5.2, compact).
- Coupon: `CouponForm` (5.5) in its own `<form>` placed outside the order `<form>` in the DOM (use CSS grid order for visual position, never nest forms).
- Payment method (`PaymentMethodPicker`, props: `methods: PaymentMethod[]`, `value`, `onChange`, `error`, `disabled`): built on `RadioGroup` (`<fieldset><legend>Payment method</legend>`); each option is a bordered card (44px+ hit area, whole card clickable): label, short description, and a `Badge tone="warning" size="sm"` "Test" when `is_test`. Only providers returned by `GET /payment-methods` are rendered (never hard-coded). One method: still rendered, preselected (clear what the user is getting). Preselection: the first non-test method; if only test exists, that one. No "choose a method" empty selection (nothing to confuse). Descriptions: manual "Bank transfer" / "Pay by bank transfer. We confirm your payment manually, then activate your access."; test "Test payment" / "For testing only. No real payment is taken."
  - Below the group, a persistent explainer for the selected method (`Alert`, `role="status"`, updates on change, not announced assertively):
    - manual: `tone="info"`, title "Bank transfer", body "After you place the order we show the bank details and your payment reference. Your access activates after we confirm your payment."
    - test: `tone="warning"`, title "Test mode", body "No real payment is taken. Orders paid this way are for testing only."
- Review: line "Placing order as {name} ({email})" (read-only text, `--text-muted`; no billing form in Phase 1, no extra data collected). `Checkbox` required: label "I agree to the Terms of Service and Refund policy" (both are links, `target="_blank"`, sr text "(opens in new tab)", `/terms`, `/refund-policy`). Error: "You must accept the terms to place your order."
- Submit `Button size="lg" fullWidth` label "Place order - {total}" (total from the server cart, tabular; updates with coupon changes, announced via the totals region). Under it, muted text (manual only): "You won't be charged online. You pay by bank transfer after this step."

### 7.4 Submit, loading and double-submit protection
1. Client validation (`react-hook-form` + zod, `mode: 'onTouched'` per `auth-account.md` 3): payment method required ("Select a payment method."), terms required. With 2 errors render `FormErrorSummary` and focus it; with 1, focus the field.
2. Request: `POST /api/v1/checkout { payment_method, accept_terms: true, expected_total: Money }` with header `Idempotency-Key: <uuid>` (CORS already allows it). Items and coupon come from the server cart; the client sends no prices (`expected_total` is only a stale-price guard, see 7.7).
3. Idempotency key: generated when the form is first valid-submitted and kept in `sessionStorage['checkout-key']` together with a fingerprint (cart line ids + quantities + coupon + method). Reused for retries of the same fingerprint (reload, timeout, double click); a new key is generated when the fingerprint changes. Cleared on success.
4. While pending: button `loading` (aria-busy, ignores clicks and Enter), a `useRef` in-flight lock rejects a second submit synchronously (covers double click before re-render), all inputs `readOnly`/`aria-disabled`, coupon form and Edit cart link inert, `beforeunload` guard on. Never clear fields on error.
5. Success (201 `{ data: Order }`): clear cart cache, navigate (replace) to `/orders/{id}/confirmation` with router state `{ placed: true }` (used only to focus the h1 and to start polling). Header badge resets to empty.
6. Errors:
| Case | UI |
|---|---|
| 422 field | inline (payment_method, accept_terms) |
| 409 price changed (`reason: price_changed`, body carries the new cart) | cart cache replaced; `Alert tone="warning"` at top of the form, focused: "Prices changed since you added these items. Your new total is {total}." The submit label shows the new total and the user must press it again (re-confirm). No order was created |
| 409 unavailable / quantity exceeded / coupon invalid | cart refreshed; Alert error "{name} is no longer available. Remove it from your cart to continue." / "Quantity for {name} is above the maximum of {n}." / "Coupon {CODE} no longer applies and was removed." with link "Review cart" |
| 403 forbidden (unverified) | verification gate (7.1.3) |
| 401 | session-expired modal (cart is saved); after login the user returns to `/checkout` |
| 429 | Alert error with the retry countdown pattern (`auth-account.md` 3.2), button locked |
| 5xx | Alert error "Something went wrong on our side. Please try again. Retrying is safe: we won't create a duplicate order." + "Reference: {request_id}" |
| network, outcome unknown | Alert warning "We couldn't confirm whether your order was placed. Check your orders before trying again, or try again: we won't create a duplicate order." + link "View my orders"; submit re-enabled, same idempotency key |
One form-level alert at a time; it receives focus (`tabIndex={-1}`, `role="alert"`).

### 7.5 Free orders
If the cart total is 0 (100% coupon), the server's cart payload carries `requires_payment: false`. Then section "Payment method" is replaced by the text "No payment is needed for this order." and the button reads "Place order". Whether access activates immediately is a BE rule (Q5); the confirmation page just renders the returned statuses.

### 7.6 States summary
loading (skeletons), empty cart, gates (7.1), ready, submitting, error alerts (7.4), success redirect. Offline: the global offline handling applies; Place order uses the unknown-outcome alert if the request fails.

### 7.7 Price re-confirm rule
Totals shown are always server-computed. If the cart total on screen differs from the server total at submit time, the server answers 409 `price_changed` (section 7.4) and creates nothing. This is the only "re-confirm" mechanism; no client-side diffing.

---

## 8. Order confirmation (`/orders/:orderId/confirmation`)

Purpose: first view after placing an order; also reachable by reload, bookmark or link from the order detail (the instructions remain available there, see 9). Data: `GET /api/v1/account/orders/{id}` (extended, section 14). Focus: `h1` on arrival (`useRouteFocus`).

### 8.1 Shared status model
Chips are always two separate chips with visible labels: "Order status" (`StatusChip kind="order"`) and "Payment status" (`StatusChip kind="payment"`), plus `Badge tone="warning"` "Test" next to Payment when `payment.is_test`.
Content by `(status, payment_status)`:

| State | Icon / tone | h1 | Body | Primary action | Secondary |
|---|---|---|---|---|---|
| PENDING / PENDING, manual | clock, `--warning` | "Order placed" | "We're waiting for your payment. Your access activates after your payment is confirmed. This isn't instant: we confirm bank transfers manually." + instructions panel (8.2) | "View order" (`/dashboard/orders/{id}`) | "Cancel this order" link-button (9.4), "Go to dashboard" |
| PENDING / PENDING, test | flask, `--warning` | "Order placed" | "This is a test order. No real payment is taken." (Alert warning persistent) + status text | "View order" | "Cancel this order" |
| CONFIRMED / PAID | check-circle, `--success` | "Payment confirmed" | "Your package is now active." Test provider: "Test payment completed. No money was taken." + test Alert | "View my packages" (`/dashboard/packages`) | "View order" |
| PENDING / FAILED | x-circle, `--error` | "Payment failed" | "We couldn't confirm a payment for this order, so your access has not been activated. If you already sent a transfer, contact us and quote reference {ref}." | "Contact support" (`/contact`) | "Buy again" (9.5), "View order" |
| CANCELLED / CANCELLED | ban, neutral | "Order cancelled" | "This order was cancelled and no access was activated. If you already sent a transfer, contact us and quote reference {ref}." | "Browse packages" | "View order" |
| REFUNDED / REFUNDED | undo, `--info` | "Order refunded" | "This order was refunded. Check My packages to see your current access." | "View my packages" | "View order" |
| unknown pair | info | "Order {number}" | "Status: {order}, payment: {payment}." (neutral fallback) | "View order" | |
The `h1` text and the status chips always agree with the API; never show "success" language while payment is not PAID. A "Payment confirmed" screen is shown only from a real PAID state.

### 8.2 Manual payment instructions (`PaymentInstructions`, props: `payment`, `order`, `contactEmail?`)
Shown when payment `provider === 'manual'` and payment_status PENDING (also on order detail, 9.3). Content comes only from the order payload (BE reads `website_settings`), never hard-coded:
```
How to pay                                           h2
+------------------------------------------------------+
| Amount to transfer           $132.30        [copy]   |
| Payment reference            ORD-000123     [copy]   |
|   Include this reference in your transfer so we      |
|   can match it to your order.                        |
|------------------------------------------------------|
| Bank details                          [Copy details] |
| <instructions text, plain, line breaks kept>         |
|  Bank: ...  Account name: ...  IBAN/Account: ...     |
+------------------------------------------------------+
What happens next                                    h3
1. Make the transfer using the details above.
2. We confirm your payment.
3. Your access activates and appears under My packages.
```
- Amount and reference rows: label (`--text-muted`), value in `--font-mono` (reference) / tabular bold (amount), `CopyButton` each (`aria-label="Copy payment reference"`, `"Copy amount"`); polite "Copied" status. The value text is also selectable (`user-select: all`) as the clipboard fallback; when `navigator.clipboard` is missing the buttons are hidden, text stays.
- Instructions text: rendered as plain text (never HTML, never `dangerouslySetInnerHTML`), `white-space: pre-line`, `overflow-wrap: anywhere`, inset panel bg `--bg-subtle` + 1px `--border`, radius `--r-md`, padding 16px. If the payload supplies `instructions_fields: [{label, value}]` render them as a `<dl>` with a copy button per value instead, plus the free text below. "Copy details" copies label/value lines (or the text) to the clipboard.
- Next steps are static text with no time promises. If a setting `payment_confirmation_note` (optional, Q3) is supplied, append it as a muted line under step 2; otherwise nothing.
- Instructions empty (not configured by admin): replace the bank-details box with `Alert tone="warning"`: title "Bank details not available yet", body "Contact us with your order number {number} and we'll send you the payment details." + `Button variant="secondary"` "Contact us" (`/contact`; if `contact_email` is public, also show it as a `mailto:` link). Never invent bank details.
- The panel is a `section` with `aria-labelledby`. Not collapsible on confirmation; on the order detail it is open while PENDING and removed otherwise.

### 8.3 Layout per breakpoint
Mobile 375:
```
[icon] Order placed                          h1
Order ORD-000123 [copy]   placed 28 Nov 2026
Order status [Pending]  Payment status [Pending]
[Alert info: We're waiting for your payment...]
How to pay (panel)
What happens next
Order summary (OrderSummary variant="order": items, totals)
[ View order (full) ]  [ Go to dashboard ]
Cancel this order (link-button)
```
Tablet 768: single column, max-width `--container-narrow` (720), actions inline.
Desktop 1280: two columns: left span 7 (heading, status, instructions, next steps), right span 5 sticky (`OrderSummary`, actions). Centered container `--container`.
Status heading block uses a 48px icon in a soft circle (`--warning-soft` / `--success-soft` / `--error-soft` / `--info-soft` / `--neutral-soft`).

### 8.4 States
loading (`SkeletonRegion label="Loading order"`: heading + two cards), error (`ErrorState inline` + retry; 404 as in section 2), pending (polling per section 11), status changed while on page (live region + content swaps; focus not moved), offline.

---

## 9. Order detail (`/dashboard/orders/:orderId`)

Shell: `DashboardLayout customer`. Same data as 8. Breadcrumb "Orders > {number}" (`/dashboard/orders`). `h1` "Order {number}" (number mono; copy button).

### 9.1 Layout
Mobile 375 (tab bar visible): single column in this order: header (h1, placed date, two chips), status panel (the 8.1 row for the current state, compact, no h1), `PaymentInstructions` (pending manual only), Items, Totals, Payment, Timeline, Actions.
```
Orders > ORD-000123
Order ORD-000123 [copy]            h1
Placed 28 Nov 2026
Order status [Pending]  Payment status [Pending]
[status Alert: We're waiting for your payment...]
How to pay (panel)  ......... only pending manual
Items                                   h2
+------------------------------------+
| 20 Tests Pack                      |
| 2 x $59.00  (was $79.00)   $118.00 |
| 40 tests - valid 1 month           |
+------------------------------------+
Prices are the prices at the time of purchase.
Subtotal $147.00 / Discount (SAVE10) -$14.70 / Total $132.30
Payment                                 h2
 Method Bank transfer [Test?]  Status [Pending]  Reference ORD-000123 [copy]
Timeline                                h2
 (ol) ...
[Cancel order]  [Contact support]
```
Tablet 768 (rail): single column, items as a table.
Desktop 1280 (sidebar): 12 col: left span 8 (status, instructions, items table, timeline), right span 4 (totals card, payment card, actions), sticky not required.
Items: `<table>` with caption "Items in this order" at >= 640 (columns: Package, Quantity, Unit price, Total; numeric right-aligned); `<ul>` cards below 640 with `<dl>`. Per item: `package_name` snapshot, type label, `quantity`, `unit_price`, `original_unit_price` struck (with "Original price" visually-hidden prefix), `line_total`, tests ("{n} tests" or "Unlimited tests") and validity ("1 month"/"No expiry"). Heading note (`--text-muted`): "These are the prices you paid at the time of purchase. Later price changes don't affect this order."

### 9.2 Totals
`OrderSummary variant="order"`: Subtotal, Discount ({coupon_code}) when > 0, Total. "Prices include tax." footnote as 5.6. No tax row, no invoice download (decision #17); a quiet line "Use this page as your receipt." is NOT added (do not invent policy wording).

### 9.3 Payment card
Rows (`<dl>`): Method (label map, with test Badge), Payment status (`StatusChip kind="payment"`), Reference (mono, copy), Paid on ({`paid_at`} medium date-time, only when set). Pending manual: the "How to pay" panel sits above (9.1), and a link "Payment history" (`/dashboard/payments`).

### 9.4 Timeline (`OrderTimeline`, props: `steps: {id, label, at?: string, state: 'done'|'current'|'upcoming'|'failed'|'cancelled'}[]`)
Derived on the client from the order and payment fields only (no invented events):
| Order situation | Steps |
|---|---|
| Pending, manual | 1 "Order placed" {created_at} done; 2 "Awaiting payment confirmation" current; 3 "Access activated" upcoming (text "Activates after payment is confirmed") |
| Paid and confirmed | "Order placed" done; "Payment confirmed" {paid_at} done; "Access activated" {fulfilled_at} done |
| Failed | "Order placed" done; "Payment failed" failed |
| Cancelled | "Order placed" done; "Order cancelled" {cancelled_at} cancelled |
| Refunded | "Order placed" done; "Payment confirmed" done; "Refunded" {refunded_at if provided, else no date} done |
Markup: `<ol>` vertical, 24px marker (`--timeline-dot`) with 2px connector, marker = icon (check, clock, circle, x, ban) in tone color; label 600; `<time datetime>` muted below; state is also in text for assistive tech: visually-hidden suffix ", completed" / ", current step" / ", not yet reached" / ", failed" / ", cancelled"; `aria-current="step"` on the current item. Never color alone. Upcoming steps use `--text-faint` text (>= 14px) and `--border-strong` marker.

### 9.5 Actions
- "Cancel order" (section 9.6) only when `status === PENDING && payment_status === PENDING`.
- "Buy again" `Button variant="secondary"` for CANCELLED, FAILED, REFUNDED, CONFIRMED orders: adds each item whose package is still active to the cart (quantity clamped) then goes to `/cart`; items no longer available are skipped and listed in an info toast "{name} is no longer available." (P2: hide the button when no item can be re-added).
- "Contact support" link (`/contact`) on Failed, Cancelled and Pending.

### 9.6 Cancel own pending order (decision #12)
Flow: `Button variant="secondary"` "Cancel order" (also the link-button on the confirmation page) opens `ConfirmDialog role="alertdialog"` `destructive`:
- title "Cancel this order?"
- description "This order will be cancelled and no access will be activated. If you already sent a bank transfer, contact us before cancelling so we can match your payment."
- confirm "Cancel order" (danger), cancel "Keep order" (initial focus on "Keep order").
- Submitting: confirm `loading`, dialog `dismissible={false}`. `POST /api/v1/account/orders/{id}/cancel` (idempotent: cancelling an already cancelled order returns 200 with the order).
- Success: dialog closes; toast "Order cancelled." (polite); query refetch; page switches to the Cancelled state; focus goes to the status heading (the confirmation `h1`, or the status panel heading on the detail page, `tabIndex={-1}`).
- Errors: 409 `conflict` (payment confirmed in the meantime): dialog closes, `Alert tone="warning"` above the status panel "This order can't be cancelled because its payment was just confirmed." + refetch. 404/403: ErrorState 404. 5xx/network: `Alert tone="error"` inside the dialog "We couldn't cancel this order. Try again." (dialog stays open, confirm re-enabled).
- Paid orders: no cancel button. Text under the actions on a PAID order: "Need a refund? Contact support. Refunds are handled by our team." (decision #7/#12, links to `/refund-policy` and `/contact`).
Orders table (existing `/dashboard/orders`): add no inline cancel; the row links to the detail. Confirmation page and detail are the only places.

### 9.7 States
loading (`SkeletonRegion`: header, items card, totals card, timeline), error (ErrorState inline + retry), 404, success, polling (11), cancel states (9.6).

---

## 10. Test provider and manual payment labeling (decision #9)

Rules (hard):
1. The checkout shows only providers returned by `GET /payment-methods`. The server never returns `test` in production configuration; QA must verify this. Defense in depth (optional): the FE drops any `is_test` method when `import.meta.env.PROD` unless `VITE_ALLOW_TEST_PAYMENTS === 'true'`.
2. Whenever a test method is available: persistent `Alert tone="warning"` at the top of `/cart` and `/checkout` ("Test mode" / "No real payment is taken in test mode."); the test option carries the `Badge` "Test"; the explainer under the picker (7.3).
3. Any order or payment with `is_test: true` shows `Badge tone="warning"` "Test" next to the payment chip in: order detail, confirmation, orders list (Payment column), payments list (already done), and the order status copy "Test payment completed. No money was taken." instead of generic success copy.
4. `TestModeNotice` is a single component (`variant: 'banner'|'inline'|'badge'`) to keep copy consistent. Warning tone (not info) in both themes; text contrast per `tokens.md` 7 (`--warning` on `--warning-soft`).
5. Manual payment is described as "Bank transfer" everywhere the user sees it. Never use "Paid", "Payment successful" or green success styling until the API reports PAID.

---

## 11. Polling and refresh behavior (confirmation and detail)

Hook `useOrderPolling(orderId)` wraps the single order query (`GET /account/orders/{id}`); never poll lists.

Poll only when ALL hold: `status === 'PENDING' && payment_status === 'PENDING'`; the document is visible; the browser is online; the user has not turned on data saving (`navigator.connection?.saveData !== true`, and `prefers-reduced-data` not matching); fewer than 2 minutes have elapsed since the page mounted.
Schedule (back-off): 3s, 5s, 8s, 13s, 20s, then every 30s until the 2-minute cap (about 7 requests total). Each success with unchanged state resets nothing; the schedule only moves forward.
Stop when: state leaves PENDING/PENDING (then invalidate `account/overview`, `account/packages`, `account/orders`, `account/payments`); 2-minute cap reached; 401/403/404 (stop silently; 401 triggers the existing session modal); unmount; 3 consecutive failures (then show the muted line "We couldn't refresh the status. We'll try again when you return to this page." and stop).
Pause/resume: hidden tab pauses; on `visibilitychange` to visible and on `online`, do one immediate refetch and, if still within the 2-minute window, continue the schedule. After the cap, data refreshes only on window focus (`refetchOnWindowFocus`, `staleTime` 30s) and on manual refresh.
Data saver or after cap: show `Button variant="ghost" size="sm"` "Check status" with the text "Last checked {relative time}" (muted, `<time>`). The button is also shown while polling is active (it triggers an immediate refetch, `loading` state, polite status "Status unchanged." or the new state announcement).
Manual orders typically stay pending for a long time. After the cap, the pending panel adds the muted line: "We'll update this page when your payment is confirmed. You can close it and check back under Orders." (no time promise).
Announcements: a `role="status"` `aria-live="polite"` region (present from first render) receives "Payment confirmed. Your package is now active." / "Payment failed." / "Order cancelled." / "Order refunded." when the status changes. Focus is never moved on a poll update. Content swaps in place; the chips update; the heading text changes (the live region carries the announcement, not the heading).
Reduced network: no polling for hidden tabs, no polling after the cap, requests carry no body, and the order endpoint should send `ETag` (BE nice to have) so unchanged polls return 304.

---

## 12. My Packages: live remaining tests, expiry and queued

The existing page (`pages/account/MyPackagesPage.tsx`, `EntitlementCard`, `Meter`, `RelativeTime`, tabs Active/Expired) stays. Additions for S4:
1. Data freshness: `useAccountPackages` uses `staleTime` 30s, `refetchOnWindowFocus: true`, `refetchOnMount: 'always'` when arriving from a confirmation/detail link or after a poll saw PAID (the polling hook invalidates it). No interval polling here.
2. Meter shows the live `tests_remaining` of `tests_total` ("14 of 20 tests left", running low at <= 20%, "No tests left" at 0, "Unlimited tests"), bar from `tests_used`. Hybrid: expiry line `Expires {date}` AND meter; text "Access ends when tests run out or on {date}, whichever comes first." (decision #5), shown only when both limits exist.
3. Expiry: `RelativeTime showRelative`, "Expires 12 Mar 2027 (in 3 months)"; <= 7 days: chip "Expiring soon" (existing `chipStatus`); past: "Ended {relative}".
4. Queued (`state: 'SCHEDULED'`, decision #6): chip "Queued", line "Starts when your current package ends" and "Starts {date}" when `starts_at` is known. The cards sort active first by expiry (server), queued last.
5. Pending purchase hint (new): when the account has at least one order PENDING/PENDING, show above the tabs `Alert tone="info"` (`role="status"`): "You have {n} order(s) waiting for payment. Your access activates after payment is confirmed." with link "View order" (n = 1: to `/dashboard/orders/{id}`; n > 1: to `/dashboard/orders?status=PENDING`). Data: `GET /account/orders?status=PENDING&per_page=5` (Q7). Hidden when 0; failure hides it silently.
6. Buy again / Buy more (cartEnabled): "Buy more" (`/packages`, existing) unchanged; the expired card's "Browse packages" becomes `Button variant="secondary" size="sm"` "Buy again" when `package_slug` exists: adds that package to the cart and goes to `/cart` (not directly to checkout), otherwise stays "Browse packages".
7. Empty states unchanged ("You don't have an active package" / "Choose a package to start practicing." / "Browse packages").
8. Overview page: no change except the Recent transactions row for a pending manual payment shows the existing "Pending" chip and the muted note from `auth-account.md` 10.4: "Bank transfer payments stay pending until we confirm them." (S4-1 owns this wording; it stays as written).

---

## 13. Components and props (FE reference)

New, under `frontend/src/features/{cart,checkout,orders}` (S4-3 owned paths); shared primitives only if reused.

| Component | Props | States |
|---|---|---|
| `CartProvider` / `useCart` | see 3 | loading, ready, error, merging |
| `CartButton` | `count`, `onOpen`, `asLink?` | 0 (no badge), n, 99+, bump |
| `MiniCartDrawer` | `open`, `onClose` | loading, empty, ready, unavailable line, error |
| `CartLine` | `line`, `variant: 'page'|'checkout'`, `onQuantity`, `onRemove`, `pending`, `error` | default, pending, unavailable, price changed, error |
| `QuantityStepper` | `value`, `min`, `max`, `onChange`, `disabled`, `label` | default, min, max, clamped, disabled |
| `CouponForm` | `coupon`, `onApply(code)`, `onRemove`, `disabled`, `guest` | idle, applying, applied, invalid, used, throttled, error, guest |
| `OrderSummary` | `variant`, `items|lines`, `subtotal`, `discount`, `coupon`, `total`, `loading`, `footer` | loading, normal |
| `PaymentMethodPicker` | `methods`, `value`, `onChange`, `error`, `disabled` | none, one, many, error, disabled |
| `TestModeNotice` | `variant: 'banner'|'inline'|'badge'` | static |
| `CheckoutGate` | `user`, `settings` | unverified (resend cooldown), verified |
| `PriceChangeAlert` / `FormAlert` | `tone`, `title`, `children` | focusable |
| `PaymentInstructions` | `order`, `payment`, `contactEmail?` | configured, structured fields, empty, copied |
| `OrderStatusPanel` | `order`, `payment`, `polling`, `variant: 'page'|'compact'` | all rows of 8.1 |
| `OrderTimeline` | `steps` | per 9.4 |
| `OrderItems` | `items` | table (>= 640) / cards |
| `CancelOrderDialog` | `order`, `open`, `onClose` | idle, submitting, 409, error |
| `useOrderPolling` | `orderId` | per 11 |

Existing extensions: `Modal` (optional `placement`), `PurchasePanel`/`PackageCard` (`pending`), `StatusChip` (order CONFIRMED label "Confirmed"; payment unchanged), `RadioGroup` (options accept `description?` and `badge?`; if not supported extend rather than fork).

Copy strings reference (single list):
- Cart: "Cart", "Your cart is empty" / "Add a package to get started." / "Explore packages", "Remove", "{name} removed from cart.", "Undo", "Quantity", "Up to {max} per order", "The most you can order is {max}.", "Subtotal", "Discount ({CODE})", "Total", "Checkout", "View cart", "Go to cart", "Added to cart.", "Already in your cart.", "Could not add to cart. Try again.", "This package is no longer available. Remove it to continue.", "The price changed from {from} to {to}.", "Your cart was saved to your account.", "Have a coupon code?", "Coupon code", "Apply", "This code isn't valid or has expired.", "You've already used this code.", "Log in at checkout to use a coupon code.".
- Checkout: "Checkout", "Order summary", "Edit cart", "Payment method", "Bank transfer", "Test payment", "Test", "Review", "I agree to the Terms of Service and Refund policy", "You must accept the terms to place your order.", "Select a payment method.", "Place order - {total}", "Verify your email to place your order", "No payment method is available right now. Try again later or contact us.", "Prices changed since you added these items. Your new total is {total}.".
- Confirmation/detail: per tables in 8 and 9. "How to pay", "Amount to transfer", "Payment reference", "Include this reference in your transfer so we can match it to your order.", "Bank details", "Copy details", "What happens next", "Your access activates after your payment is confirmed.", "Order placed", "Payment confirmed", "Payment failed", "Order cancelled", "Order refunded", "Cancel order", "Keep order", "Order cancelled.", "Check status", "Last checked {time}".

---

## 14. Contract proposals for S4-2 (not in `api-contract.md` yet; BE to confirm or counter-propose)

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/cart` (auth) | priced lines (`CartLine` of section 3), `subtotal`, `discount`, `total`, `coupon`, `requires_payment`, per-line `available`, `max_quantity`, `price_changed` |
| `POST /api/v1/cart/items {package_id, quantity}`, `PATCH /api/v1/cart/items/{id} {quantity}`, `DELETE /api/v1/cart/items/{id}` | server clamps to `max_quantity`; 409/422 with reason when unavailable |
| `POST /api/v1/cart/merge {items}` | idempotent merge: `min(max, max(server, local))`; returns cart plus `adjusted[]`, `dropped[]` |
| `POST /api/v1/cart/coupon {code}`, `DELETE /api/v1/cart/coupon` | rules of decision #13; errors `coupon_invalid`, `coupon_already_used`; throttled |
| `GET /api/v1/payment-methods` (public) | `[{ id: 'manual'|'test', label, description, is_test }]` only configured and allowed providers; `test` never returned in production |
| `POST /api/v1/checkout {payment_method, accept_terms, expected_total}` + `Idempotency-Key` | creates order, items snapshot, payment (PENDING); 201 `{data: Order}`; 409 with `reason` (`price_changed|item_unavailable|quantity_exceeded|coupon_invalid|empty_cart`); 403 when unverified; same key returns the same order |
| `POST /api/v1/account/orders/{id}/cancel` | only PENDING/PENDING owned orders; idempotent; 409 when no longer cancellable |
| `GET /api/v1/account/orders?status=PENDING` | filter (also used for the My Packages hint) |
| Order payload additions | `number` (short human reference, e.g. `ORD-000123`), `payment` object `{ provider, method, status, is_test, reference, paid_at, instructions?: { text, fields?: [{label, value}] } }`, optional `refunded_at` |
Error envelope extension: a top-level `reason` string on 409/422 for the cases above (machine-readable; FE never parses `message`).

## 15. Accessibility

Focus management
| Event | Focus goes to |
|---|---|
| route change to cart/checkout/confirmation/detail | `h1` (via `useRouteFocus`) |
| Add to cart | stays on the button; toast + header live region announce |
| open mini cart / close | first interactive in the drawer / the cart button |
| quantity change | stays on the stepper; totals region announces |
| remove line | next line's Remove, else previous, else empty-state heading; toast announces with Undo |
| coupon apply success | stays on the Remove-coupon button (the field is replaced) |
| coupon error | stays in the input (`aria-invalid`, error via `aria-describedby`) |
| submit with 1 invalid / 2 invalid | that field / `FormErrorSummary` |
| submit error (form-level) | the Alert (`tabIndex -1`) |
| submit success | confirmation `h1` |
| cancel dialog open / success | "Keep order" / the status heading |
| poll status change | not moved; live region announces |

Live regions (present from first render, content inserted later; polite unless stated)
- Totals: a visually-hidden `role="status" aria-live="polite" aria-atomic="true"` sibling of the summary announces "Cart updated. {n} items. Total {total}." debounced 500ms after quantity, remove, coupon or merge changes (never on first load, never per keystroke). The visible totals themselves are NOT live (avoids double reads). `aria-busy` on the summary while a change is pending.
- Coupon: separate status region "Coupon {CODE} applied. You save {amount}." / "Coupon removed." (errors come through the field's `aria-describedby` and are also written to this region once).
- Header count: "Cart updated, {n} items".
- Order status: region described in 11. Errors: form-level Alerts use `role="alert"`.
Other
- Semantic: one `h1` per page, `h2` per section, `h3` for sub-blocks. Totals use `<dl>`. Items on the order detail are a real `<table>` with `<caption class="visually-hidden">` and `<th scope="col">` >= 640, `<ul>` cards with `<dl>` below. Timeline is an `<ol>`.
- Radio group: `fieldset/legend`, arrow keys move and select, each option has its description in `aria-describedby`. Test badge text is in the DOM ("Test"), not only color.
- Disabled submit uses `aria-disabled` with a visible reason (unverified, unavailable item) so it stays focusable; native `disabled` only while loading.
- Targets 44px on touch for stepper buttons, Remove, copy buttons, radio cards, drawer close.
- Prices: tabular numerals, `<s>` for original prices with visually-hidden "Original price ", discounts with visually-hidden "Discount: ".
- Copy buttons confirm with "Copied" via polite status; value text is selectable.
- Status is never color only: chips and timeline markers use icon + text.
- Reduced motion: badge bump, drawer slide, accordion are instant or fade-only. Forced colors: card borders and radio card selection use `CanvasText`/`Highlight` outlines.
- Keyboard: tab order = DOM order; drawer and dialogs trap focus (native `<dialog>`); Esc closes the drawer; Enter in the coupon field applies the coupon only (separate form).
- No timers expire silently: polling stops visibly (11); the 429 countdown never removes the way to leave the page.
- Test hooks: roles and labels only (e.g. `getByRole('button', {name: 'Place order - $132.30'})`).

## 16. Dark and light
- All surfaces use semantic tokens (`--surface`, `--bg-subtle`, `--border`, `--text*`); no hex in feature CSS. Summary card, instructions panel and drawer are solid `--surface` (no glass; glass is forbidden on checkout per `UI_UX_GUIDELINES`).
- Instructions inset: `--bg-subtle` bg with 1px `--border` in light; `--surface-raised` with `--border` in dark (so it separates from the `--surface` card).
- Tones: `--warning` (test, pending), `--success`, `--error`, `--info`, `--neutral-soft` from tokens; text-on-soft contrast already verified in `tokens.md` 7. Cart badge: `--primary` on `--on-primary` (7.9 dark, 11.0 light).
- Selected payment card: 2px `--accent` border (3:1+ against `--surface` in both themes, `--focus-ring` stays for keyboard focus) plus a filled radio and check icon, never border color alone.
- Struck original prices use `--text-faint` (>= 14px).
- QA: screenshots at 375/768/1280 in both themes for cart (empty, lines, coupon applied, unavailable), mini cart, checkout (unverified, test, manual, error), confirmation (each row of 8.1), order detail (pending, paid, cancelled), cancel dialog.

## 17. Tokens
New sizes only, no new colors; recorded in `docs/design/tokens.md` section 12: `--cart-drawer-w: 400px`, `--summary-top: calc(var(--header-h) + 16px)` (sticky offset for summary cards), `--timeline-dot: 24px`, `--timeline-line: 2px`, `--qty-input-w: 56px`. Reuses `--sticky-bar-h` (64px) for the mobile cart bar.

## 18. Open questions

1. Bank-transfer instructions are private settings; this spec assumes they arrive inside the authenticated order payload (`payment.instructions`). Is structured data (bank name, account name, IBAN, per-field copy) wanted, or one free-text setting? Who edits it (Admin settings, S5)?
2. Short human order reference (`number`) and the payment reference to quote in the transfer: BE to define (`ORD-000123` style). If absent, the FE shows the ULID (26 chars, copyable).
3. Optional public setting `payment_confirmation_note` for a confirmation-time sentence (decision: never invent a timing; empty hides it).
4. Coupons for guests: spec hides the coupon control for guests (apply after login). Confirm, or add a public `POST /coupons/validate` preview.
5. Free orders (total 0 after a 100% coupon): does access activate immediately without admin confirmation? Conflicts with "no entitlement before verified or admin-confirmed payment"; default here is to render whatever statuses the API returns and hide the payment method.
6. HYBRID packages: assumed cap 1 per order (decision #8 names quantity-type only). Confirm that `max_quantity` returned by the API is authoritative.
7. `GET /account/orders?status=` filter and `refunded_at` are proposals (section 14).
8. Buy now for a package already in the cart: spec keeps the existing quantity. Confirm vs. resetting to 1.
9. Should "Buy again" from an order re-add all items or only still-active ones (spec: only active, with a toast listing skipped)?
10. Optional (P2) stack notes and "already owned" info need the entitlements list on package pages for signed-in users; cut if it adds requests.
