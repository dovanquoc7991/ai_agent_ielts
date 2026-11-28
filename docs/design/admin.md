# Admin Spec (S5-1)

Target: `frontend/src/pages/admin/*`, `frontend/src/features/admin/*`. Lazy-loaded, guarded by role ADMIN. Reuses: `DashboardLayout` (admin variant), `DataTable`, `Menu`, `Modal`/`ConfirmDialog`, `Tabs`, `Meter`, `StatusChip`, `FormErrorSummary`, `StatCard`, `Alert`, `EmptyState`, `ErrorState`, `Skeleton`, `Toast`, form fields (see `components.md`). Tokens: `tokens.md`. Decisions referenced: #2 currency, #7 refunds, #9 manual/test payments, #13 coupons, #19 contact info from settings.

## 0. Goals
- Let the business run the store with real data only: no sample numbers, no invented content.
- Every list: search/filters in URL query string, loading/empty/error states, mobile cards.
- Every destructive or money-affecting action goes through a `ConfirmDialog` and shows a Toast on result. Every mutation is audited server-side (the UI shows the log in section 13).
- Basic first: P1 = shell, Overview, Packages, Orders, Payments, Users, Coupons, Settings. P2 (same patterns, ship after) = FAQ editor, Messages, Audit log.

## 1. Shell and navigation
Uses `DashboardShell variant="admin"` (components.md section 13): topbar "Admin" `Badge tone="warning"` + 3px `--warning` top border, ThemeToggle, user Menu (items: "Back to site", "Log out"). Admin is never shown in customer nav.

Nav items (replace `adminNav()` in `navItems.ts`; icons lucide):

| Label | Route | Icon | Phase |
|---|---|---|---|
| Overview | `/admin` (end) | LayoutDashboard | P1 |
| Packages | `/admin/packages` | Package | P1 |
| Users | `/admin/users` | Users | P1 |
| Orders | `/admin/orders` | Receipt | P1 |
| Payments | `/admin/payments` | CreditCard | P1 |
| Coupons | `/admin/coupons` | Ticket | P1 |
| Messages | `/admin/messages` | Inbox (badge = unread count, hidden at 0) | P2 |
| FAQ | `/admin/faq` | HelpCircle | P2 |
| Website settings | `/admin/settings` | Settings | P1 |
| Audit log | `/admin/audit` | ScrollText | P2 |

Detail/other routes: `/admin/packages/new`, `/admin/packages/:id`, `/admin/users/:id`, `/admin/orders/:id`, `/admin/coupons/new`, `/admin/coupons/:id`. Unknown admin route: ErrorState 404 inside shell. Non-admin: ErrorState 403 inside shell (never a flash of content).

Per breakpoint (matches components.md section 13):
```
375 (<640): topbar [hamburger] [Admin badge] [theme] [user]    drawer 280px, 48px rows, modal, focus trap
            content single column, padding --gutter

768 (640-1279): rail 72px | content            1280+: sidebar 248px | content (max --container-wide)
 [icon]                                          Logo / "Admin" badge
 [icon]  tooltips on hover/focus                 nav rows 44px, user card + Log out at bottom
```
Note: the request mentioned bottom tabs; with 10 items they do not fit, so admin keeps the drawer (components.md open question 3). Customer keeps bottom tabs.

Page header pattern (`AdminPageHeader`): `h1` (focus target on route change), optional description, right-aligned primary action (full width below title at <640). Breadcrumb on detail pages ("Packages / Edit").

Common list toolbar (`ListToolbar`): `SearchField` (debounced 300ms, in `role="search"`), filter `Select`s, "Clear filters" link button (only when filters active), results count live region "{n} results". At <640 filters collapse behind a "Filters ({n})" secondary Button opening a bottom-sheet Modal with the same fields and [Apply filters] / [Clear filters]; search stays visible.

Common states for every list: loading = DataTable skeleton; empty (no data at all) = EmptyState with create CTA where applicable; empty (filters) = "No results" / "Try changing or clearing your filters." / "Clear filters"; error = inline ErrorState "Something went wrong" + "Try again" (toolbar stays). Forms: validate on blur, `FormErrorSummary` on invalid submit, 422 mapped to fields, submit Button `loading`, "Save changes" disabled until dirty, unsaved-changes guard (browser `beforeunload` + route blocker ConfirmDialog: "Discard changes?" / "You have unsaved changes." / [Discard] [Keep editing]). Money inputs: user types major units ("49.00"), API gets minor units (decision #2); show the currency code as a field suffix from settings.

## 2. Overview (`/admin`)
Wireframe 1280:
```
Overview
[Users][Active packages][Orders][Revenue][Pending payments]     5 StatCards, grid auto-fit min 200px
Recent transactions                                [View all payments]
| Reference | Customer | Method | Amount | Status | Date |
```
- 768: stat cards 3+2 columns; table hides priority-3 columns. 375: stat cards 2 columns (Pending payments last, spans full width), transactions as cards (5 items).
- StatCard values from API only: Users (total), Active packages (count of Active packages), Orders (total), Revenue (sum of paid minus refunded, formatted with currency; hint "Paid orders, after refunds"), Pending payments (count; card links to `/admin/payments?status=pending`, and shows `StatusChip` tone warning when > 0). No trend arrows, no fake deltas.
- Per-card states: loading, error with "Try again" (cards independent), value 0 shows "0" (not "--"). Recent transactions: last 5; empty "No transactions yet" / "Payments will appear here once customers check out."
- A11y: stat cards in `<ul>`; each `aria-label` "{label}: {value}".

## 3. Packages (`/admin/packages`)
List: `Tabs` (as link tabs, URL `?status=`): All, Draft, Active, Inactive, Archived, each with count. Default tab: All excluding Archived? Decision: default "Active"... use All (shows everything except Archived; Archived has its own tab). Toolbar: search (name), type `Select` (all types from API), sort `Select` (Display order, Newest, Price). Action: [Create package] primary.

Columns (DataTable): Name (primary, link; "Featured" star icon + sr text), Type (p2), Price (end, p1; original price struck below), Tests (p2; number or "Unlimited"), Validity (p3; "30 days"/"No expiry"), Status (StatusChip kind="package", p1), Order (display order, p3), Updated (p3). Row actions Menu: Edit, Preview on site (only Active), Mark featured/Remove featured, Activate/Deactivate, Archive (destructive), Restore (archived rows only). Mobile card: name + status chip, dl: Type, Price, Tests, Validity; kebab menu.

Empty (no packages): "No packages yet" / "Create your first package to start selling." / [Create package].

### Create/edit form (`/admin/packages/new`, `/:id`)
Layout 1280: two columns, form (left, 60%) and sticky live preview (right, 40%, top `--summary-top`). 768: single column, preview below "Basics" in a collapsible `<details open>` "Preview". 375: single column, preview in a bottom-sheet opened by a sticky bar button "Preview" (bar `--sticky-bar-h`, with [Save changes]).

Sections (each a `fieldset`+`legend`, Card):
1. Basics: Name (required, max 120), Slug (auto from name until edited, shows "/packages/{slug}", unique; error "This URL is already used."), Short description (required, Textarea max 200, counter), Detailed description (Textarea max 5000, plain text; line breaks kept).
2. Type and access: Type (`Select`, options from API `package types`; required; changing type shows only relevant fields below, hidden values are cleared on save with a note).
   - Quantity type: Number of tests (integer >= 1, required) or Switch "Unlimited tests" (disables the number); Max quantity per order (integer >= 1, default 1; hint "How many units a customer can buy in one order."); validity optional.
   - Monthly / Yearly (subscription): Validity value (integer >= 1) + Validity unit `Select` (Days, Months, Years); tests = Unlimited tests switch default On; Max quantity fixed 1, field read-only with hint "Subscriptions are limited to 1 per order."
   - Hybrid: Number of tests or Unlimited switch AND Validity value/unit (both required); Switch "Access ends when the validity period ends" (`expires_with_duration`, hint "On: access ends at the earlier of tests used up or period elapsed. Off: only tests count."), default On; Max quantity.
   - Unknown/new type (extensible): show all fields generically, none required except name/price.
   - Quantity with no validity: shows info text "Never expires." (decision #5). Stacking note (read-only, decision #6): "Same-type quantity packages add up. Time-based packages start after the current one expires."
3. Pricing: Price (required, >= 0), Original price (optional, must be >= price; error "Original price must be higher than the price."), Discount % (optional integer 0-99). Behavior: editing original+price recomputes discount % (read-only computed label "Discount: 20% off"); if admin types a discount % with original price the price recomputes; one source of truth: fields Price + Original price, discount % is derived and shown read-only (fewer conflicts). A hint states this.
4. Features: `FeaturesEditor` (see below).
5. Visibility: Status `Select` (Draft, Active, Inactive; Archived only via archive action), Switch "Featured" (hint "Shown as Recommended and on the home page."), Display order (integer, hint "Lower numbers appear first.").
6. Footer bar (sticky bottom at <1024): [Save changes] primary, [Cancel] secondary, created/updated timestamps text.

Notice (always visible at top of edit form, `Alert tone="info"`): "Edits do not change past orders. Existing orders keep the price and details they were bought with." On create it is omitted. When status Active and price changed: inline warning under Price "Customers will see the new price immediately. Past orders are unaffected."

`FeaturesEditor` props: `value: string[]`, `onChange`, `max=12`, `maxLength=120`, `errors?`. Rows: drag handle + TextField (label visually hidden "Feature {n}") + Up/Down icon buttons (`aria-label` "Move feature {n} up/down", disabled at ends) + Remove icon button ("Remove feature {n}"). [Add feature] secondary sm Button focuses the new field; Enter in a field adds a new row below. Reorder works by keyboard via Up/Down buttons (drag is progressive enhancement; no drag-only). After a move, announce "Feature moved to position {n} of {m}" (polite) and keep focus on the moved row's button. Empty rows are removed on save; empty state text "No features yet. Add the benefits customers get." Duplicate entries allowed.

`PackagePreview`: renders the real `PackageCard` with form values (`loading` false, actions disabled, `aria-hidden` for actions? use `inert` on the card) and a toggle "Card / Detail" is out of scope. Caption "Preview, updates as you type". Valid-so-far data only; blank name shows "Package name". Preview type label from selected type. Light/dark follows theme.

Archive: Menu "Archive" opens `ConfirmDialog role="alertdialog" destructive`: title "Archive this package?" / "It will no longer appear on the site or be available to buy. Existing orders and customer access are not affected." / [Archive] [Cancel]. Toast "Package archived." with action "Undo" (calls restore, 10s). Restore: ConfirmDialog non-destructive "Restore this package?" / "It returns as Draft. Activate it when you are ready to sell." / [Restore]. Deactivate: Menu item, simple confirm "Deactivate this package?" / "Hidden from the site until you activate it again." Delete is not offered (history preserved).

States: form loading skeleton; 404 package ErrorState; saving; save success Toast "Changes saved." and stay on page (create: redirect to edit with Toast "Package created."); error Alert at top "Could not save the package. Check the highlighted fields."

## 4. Users (`/admin/users`)
List: search (name/email), filters Role (All, Customer, Admin), Status (All, Active, Suspended), sort (Newest, Name). Columns: Name + email (primary, link), Role (p2, Badge), Status (p1, chip: Active success check; Suspended error ban), Orders (p3, end), Joined (p3). Mobile card: name, status chip; dl Email, Role, Joined.
Detail (`/admin/users/:id`): header (avatar, name, email, role badge, status chip, [Suspend account] danger-secondary / [Activate account]). `Tabs`: Overview (profile fields read-only: name, email, phone, joined, email verified yes/no), Entitlements (list: package, `StatusChip kind="entitlement"`, `Meter` remaining tests, activation and expiry dates; empty "No packages" / "This user has not purchased a package."), Orders (compact DataTable linking to order detail; empty "No orders yet"). Wireframe 1280: header card, tabs below, content max 960. 375: header stacked, tabs scrollable with `role="tablist"`, entitlement cards.
Suspend flow: Modal `role="alertdialog"` title "Suspend this account?" / "{Name} will be logged out and cannot log in. Their packages and orders are kept." Field Textarea "Reason (required)" min 5 chars, stored in audit log; [Suspend account] danger, [Cancel]. Activate: ConfirmDialog "Activate this account?" with optional reason. Guards: cannot suspend yourself (button disabled, `aria-disabled`, hint "You cannot suspend your own account."). Role editing is out of scope (open question). Toast "Account suspended."/"Account activated."

## 5. Orders (`/admin/orders`)
Filters: search (order number, customer email), Order status (All, Pending, Processing, Completed, Cancelled, Refunded), Payment status (All, Pending, Paid, Failed, Cancelled, Refunded), Date range (From, To native date inputs; error "End date must be after the start date."). Columns: Order number (primary link, mono), Customer (p2), Date (p2), Total (end, p1), Payment (StatusChip payment, p1), Order status (p3). Mobile card: number + payment chip; dl Customer, Date, Total, Order status.

Detail (`/admin/orders/:id`): 1280 two columns: left (items table with snapshot price/name, totals incl. coupon discount, `Timeline`), right (customer card with link, payment card: method, reference, status, [Verify payment] when manual+pending). 768/375 stacked. Header actions Menu/buttons: [Cancel order] (only Pending, destructive), [Refund] (only Paid).
`Timeline` (reuse commerce `--timeline-dot`): events from API (Order placed, Payment received/verified by {admin}, Entitlement activated, Cancelled, Refunded) as `<ol>`, each with icon, label, `RelativeTime` + absolute title.
Cancel: ConfirmDialog alertdialog "Cancel this order?" / "The customer's order will be cancelled. No access has been granted." + optional reason; only for unpaid orders. Paid orders cannot be cancelled, only refunded (helper text "Paid orders can only be refunded.").
Refund flow (decision #7), Modal md "Refund order {number}":
1. Step 1 "Refund type": Radio group: "Full refund" (default) / "Partial refund" with amount field (>= 0.01, <= refundable remaining, error "Enter an amount up to {max}.").
2. The modal evaluates the policy from API (`refund_context: {tests_used, entitlement_status}`):
   - Full refund and nothing consumed: Alert info "Full refund. The customer's access from this order will be revoked." No further choice. Confirm label "Refund {amount} and revoke access".
   - Partial refund, or any tests consumed: Alert warning "Admin decision needed. {n} of {m} tests have been used." and required Radio group "What happens to the customer's access?": "Keep access" / "Revoke access" (/ "Keep access until the current expiry" is not offered). No default selected; error "Choose what happens to access."
   Reason Textarea (required, min 5). Note: "No money is sent automatically. Refund the customer through your bank or payment account, then confirm here." (no gateway, decision #9).
3. Confirm: [Refund {amount}] danger; second ConfirmDialog is not added (the modal is the confirmation). Success Toast "Order refunded." Timeline updates. Error Alert in modal body.
Refund controls hidden for non-admins by definition (admin-only).

## 6. Payments (`/admin/payments`)
Toolbar: search (reference, order number, email), Status (Pending, Paid, Failed, Cancelled, Refunded), Method (Manual, Test; test labeled "Test (not real)"), date range. Quick tabs (`Tabs`, link): All, Needs review (pending manual), Failed. Columns: Reference (mono, primary), Order (link, p2), Customer (p2), Method (p2), Amount (end, p1), Status (p1), Date (p3). Row actions: View order, Verify payment (pending manual), Review failure (failed).
Verify flow: Modal md "Verify payment" (role dialog): summary dl (Order, Customer, Amount due, Method, Customer-submitted reference if any). Fields: "Amount received" (prefilled with due; if different, Alert warning "Amount differs from the order total. The order is only marked paid for the full amount." and confirm disabled unless equal; partial payments unsupported, open question), "Bank reference" (required text, min 4, hint "Copy it from your bank statement.", checked unique: async error "This reference was already used on another payment."), Checkbox required "I have confirmed the money was received." Confirm [Mark as paid] primary. Result Toast "Payment verified. Access has been activated." Double submit is prevented by `loading`; if API says already paid, Toast info "This payment was already verified." and refresh row.
Mark failed/reject: secondary action "Mark as failed" in same modal footer link: ConfirmDialog "Mark payment as failed?" / "The order stays unpaid and no access is granted." + optional note.
Failed review: Modal "Failed payment" read-only details (provider message from API in mono, timestamps), buttons [Close] and [View order]. No retry.
Test provider rows carry `Badge tone="warning"` "Test payment" and verify is disabled for them in production builds (API decides; UI renders what it gets).
Empty: "No payments yet" / "Payments will appear here once customers check out."; Needs review empty: "Nothing to review" / "All manual payments are verified."

## 7. Coupons (`/admin/coupons`)
List columns: Code (mono, primary), Discount ("20%" or "$10.00"), Valid (dates range, p2), Usage ("{used} / {limit}" or "{used} / unlimited", p2), Status (chip: Active success, Disabled neutral pause, Expired neutral clock, Used up neutral minus-circle, p1). Row actions: Edit, Enable/Disable, (Delete only when 0 uses: destructive confirm "Delete this coupon?" / "It has never been used. This cannot be undone."). Empty: "No coupons yet" / "Create a code to offer discounts." / [Create coupon].
Form (`/admin/coupons/new`, `/:id`, Card, single column max 640): Code (required, uppercase auto, A-Z 0-9 and -, 3-32, unique, read-only after first use), Discount type Radio ("Percent", "Fixed amount"), Value (percent 1-100; fixed > 0 with currency suffix), Valid from / Valid until (date-time, optional; until after from), Total usage limit (optional integer >= 1; hint "Counts paid orders only."), Per-user limit read-only "1 per customer" (decision #13), Minimum subtotal not offered, Switch "Enabled". Info text: "One coupon per order. Applied to the subtotal, never below 0." Edit page adds usage stats Card: Times used (paid orders), Total discounted (currency), Remaining uses, and list of last 5 redemptions (order link, date). Stats loading/empty: "Not used yet."
Disable: immediate with Toast + Undo, no dialog; Delete: dialog above.

## 8. Website settings (`/admin/settings`)
Single page, section Cards each with own [Save changes] (saves only that section; avoids a long unsaved form). Sections (`Tabs` at >= 1024 as left sub-nav anchor list, stacked cards below):
1. General: Site name (required, 60), Currency (`Select` of ISO codes, default USD; warning Alert "Changing currency does not convert existing prices or past orders." and a ConfirmDialog on change), Logo upload.
2. Logo upload (`ImageUpload`): preview box 160x64 on `--surface` with a "Preview on dark" toggle swatch pair; rules text "PNG, JPG, SVG or WebP. Max 1 MB. Recommended height 64px." Client checks type and size before upload (errors: "Use a PNG, JPG, SVG or WebP image." / "Image must be 1 MB or smaller."). Accessible dropzone is a native `<input type="file" accept>` styled as Button "Choose image" (drag and drop optional). Required field "Logo description" (alt text). [Remove logo] ghost danger with ConfirmDialog "Remove the logo?" / "The site name will be shown instead." States: empty ("No logo. The site name is shown."), uploading (progress `Meter`, role progressbar), error Alert.
3. Contact info: Support email, Phone, Address (Textarea), hint "Shown in the footer and Contact page. Leave empty to hide." (decision #19). Email/phone format validation.
4. Social links: Facebook, Instagram, X, YouTube, LinkedIn, TikTok URL fields (https only, error "Enter a full URL starting with https://"); empty hides.
5. Homepage content: Hero title (80), Hero subtitle (200), Primary/secondary CTA labels (30). Hint "Leave empty to use the default text." Link "Preview home page" (opens new tab).
6. Payment instructions (manual): Textarea (min 6 rows, max 2000) with `Badge tone="warning"` "Private" + lock icon, helper "Shown only to customers at checkout, after they place an order. Never shown on public pages." If empty: Alert warning "Customers will see 'Bank details not available yet' at checkout." Plain text, line breaks preserved. No structured bank fields (open question).
7. SEO: Default meta title (60, counter), Default meta description (160, counter), Social share image (same ImageUpload rules, optional). Search-snippet preview text box (title/URL/description) built from values.
Loading: skeleton cards; load error: ErrorState inline; save success Toast "Settings saved."

## 9. FAQ editor (`/admin/faq`, P2)
List of FAQ rows in a reorderable `<ol>` (not a DataTable): each row shows question (primary), scope Badge ("Home", "Packages", "Both"), Active Switch (label "Active"/"Hidden"; toggle saves immediately with Toast), Edit, Delete (ConfirmDialog "Delete this question?" / "It will be removed from the site."), Up/Down buttons (same keyboard reorder + announcements as FeaturesEditor) and drag handle. Filter: scope Select (All, Home, Packages). Create/edit in Modal md: Question (required, 200), Answer (required, Textarea 2000, plain text), Scope Checkbox group (Home page, Packages page; at least one, error "Choose where this question appears."), Active switch. Reorder saves on each move (optimistic, revert + Toast error on failure). Mobile: actions in kebab Menu, Up/Down remain visible. Empty: "No questions yet" / "Add the questions customers ask most." / [Add question].

## 10. Contact messages (`/admin/messages`, P2)
List (DataTable, rows unread bold with 8px dot + sr text "Unread"): From (name + email, primary), Subject (p2, truncated), Received (p1), Status (Unread info chip with mail icon / Read neutral / Handled success check). Filters: Tabs All, Unread, Handled. Row click via primary link opens detail in a side panel at >= 1024 (right panel 480px) and full page `/admin/messages/:id` below. Detail: sender, email (`mailto:` link), date, message body (plain text, `white-space: pre-wrap`, never rendered as HTML), actions [Mark as handled] / [Mark as unread], [Reply by email] (mailto). Opening marks read. Empty: "No messages" / "Messages from the contact form will appear here." Nav badge shows unread count.

## 11. Audit log (`/admin/audit`, P2, read-only)
Filters: Actor (search), Action (Select: created, updated, archived, refunded, verified, suspended...), Target type (Package, User, Order, Payment, Coupon, Settings, FAQ), date range. Columns: Time (p1), Actor (p1), Action (p1), Target (link when exists, p2), IP (p3, mono). Row expand button ("Show changes") reveals before/after as a `<dl>` diff (changed fields only, old struck/`--error-soft`, new `--success-soft`, text labels "Before"/"After", never color alone; secrets masked by API). Mobile: card with expandable `<details>`. No edit or delete controls. Empty: "No activity yet" / "Admin actions will be recorded here."

## 12. Shared components (new)
- `AdminPageHeader {title, description?, actions?, breadcrumb?}`
- `ListToolbar {search, filters, onClear, activeCount, resultsCount}` (with mobile Filters sheet)
- `FeaturesEditor`, `PackagePreview`, `ImageUpload {value, onUpload, onRemove, accept, maxBytes, altLabel}`, `Timeline {events}`, `ReasonDialog {title, description, confirmLabel, reasonRequired, minLength, onConfirm}` (used by suspend, cancel, refund variants), `SortableList` (FAQ), `StatCard` (existing).
- Hooks: `useUnsavedChangesGuard(dirty)`, `useListQuery(searchParams)`.

## 13. Tokens
No new colors. Sizes only (add to `tokens.md` section 13): `--admin-preview-w: 380px` (package preview column), `--admin-panel-w: 480px` (messages side panel), `--logo-preview-h: 64px`. Everything else reuses existing tokens (`--timeline-dot`, `--sticky-bar-h`, `--rail-w`, `--sidebar-w`). Dark/light: only semantic tokens; diff colors use `--success-soft`/`--error-soft` plus text labels; verify in both themes.

## 14. Accessibility
- Page `h1` per route, receives focus on navigation; breadcrumb `nav aria-label="Breadcrumb"`.
- Tables: real `<table>` with caption; mobile cards as list; status chips always icon + text.
- Modals: native `<dialog>`; destructive uses `alertdialog` with initial focus on Cancel; focus returns to trigger (or, when the row disappears, to the list heading). Submit disables dismiss.
- Forms: visible labels, required text, `aria-describedby` for hint/error, `FormErrorSummary` focus on invalid submit, errors announced by summary only.
- Reorder: keyboard Up/Down buttons and live announcements; drag is optional.
- Toasts for outcomes (polite; error assertive); list result counts via polite region.
- Switches/toggles in tables have row-specific names ("Active: {question}").
- Contrast per tokens; focus ring 2px; 44px targets on coarse pointers; no hover-only actions (kebab always visible).
- Reduced motion: no counters animation, no slide.
- Private settings field has text "Private", not only an icon.

## 15. Open questions
1. Role editing (promote to admin) and user deletion: not designed; default is not offered in Phase 1.
2. Partial payment amounts: spec blocks verifying when amount differs; confirm business rule.
3. Payment instructions: single free text vs structured bank fields (also raised in commerce.md).
4. Admin mobile uses drawer instead of bottom tabs (10 items); confirm.
5. Free (100% coupon) orders: do they appear in Payments as "Paid" automatically? Rendering whatever API returns.
6. Package discount %: derived from price and original price (read-only) to avoid conflicts; confirm vs. editable field.
7. Audit log retention and CSV export: out of scope.
8. Does "Mark as failed" need to exist for manual payments, or only cancel the order? Included as optional.
