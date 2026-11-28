import type { LegalDocument } from './types'

/**
 * Neutral draft, to be reviewed by the business (docs/DECISIONS.md #18).
 * No refund period, percentage or timeline is stated: the business has not decided them.
 */
export const refund: LegalDocument = {
  title: 'Refund Policy',
  seoDescription: 'How cancellations and refunds work for {site_name} packages.',
  sections: [
    {
      id: 'overview',
      heading: '1. Overview',
      body: ['This policy explains how cancellations and refunds work for packages bought on {site_name}.'],
    },
    {
      id: 'cancel',
      heading: '2. Cancelling an unpaid order',
      body: ['You can cancel your own order while its payment is still pending.'],
    },
    {
      id: 'requests',
      heading: '3. Refund requests',
      body: [
        'Refunds for paid orders are decided and issued by our team. To ask for one, contact us with your order number.',
      ],
    },
    {
      id: 'full',
      heading: '4. Full refunds',
      body: ['If a full refund is approved, the access granted by that order is removed.'],
    },
    {
      id: 'partial',
      heading: '5. Partial refunds and used tests',
      body: [
        'If tests from the package have already been used, or a partial refund is requested, we review the request case by case.',
      ],
    },
    {
      id: 'paid',
      heading: '6. How refunds are paid',
      body: ['Approved refunds are returned using the method described when the refund is confirmed.'],
    },
    {
      id: 'contact',
      heading: '7. Contact',
      body: ['Use the contact page for any question about a refund.'],
    },
  ],
}
