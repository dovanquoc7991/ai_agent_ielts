# ADR-004: Money, Currency and Tax

Status: Accepted (user-approved 2026-11-28, decisions #2, #3, #17; migrated 2026-11-29)

## Decision
- Single currency, ISO code in website settings, default USD. The currency locks once an order exists.
- Amounts are stored and transferred as integers in minor units (`{ amount, currency }`).
- Prices are tax-inclusive; no tax is computed (`tax_rate` setting nullable and off).
- No PDF invoices; the order detail page is the receipt.

## Consequences
- The MySQL rule "DECIMAL for money" does not apply: integer minor units are the approved representation.
- Multi-currency, tax and invoicing remain open questions (`docs/product/BILLING_AND_SUBSCRIPTIONS.md`).
