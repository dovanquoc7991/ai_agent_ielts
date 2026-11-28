import type { LegalDocument } from './types'

/** Neutral draft, to be reviewed by the business (docs/DECISIONS.md #18). */
export const terms: LegalDocument = {
  title: 'Terms of Service',
  seoDescription: 'The terms for using {site_name} and buying packages.',
  sections: [
    {
      id: 'introduction',
      heading: '1. Introduction',
      body: [
        'These terms describe how you may use {site_name} and buy packages from it. By creating an account or placing an order you agree to them.',
      ],
    },
    {
      id: 'service',
      heading: '2. The service',
      body: [
        '{site_name} sells access to IELTS-style mock tests and practice in packages. We do not provide courses, classes or tutoring.',
      ],
    },
    {
      id: 'accounts',
      heading: '3. Accounts',
      body: [
        'You are responsible for the accuracy of your account details and for keeping your password confidential. Tell us if you think your account has been used without permission.',
      ],
    },
    {
      id: 'packages',
      heading: '4. Packages and access',
      body: [
        'Each package page states what the package includes, its price, and any limits on tests or time. Access is activated on your account after payment is confirmed. Time-based access starts when the package is activated.',
      ],
    },
    {
      id: 'prices',
      heading: '5. Prices and payment',
      body: [
        'Prices are shown in the currency displayed on the site. An order is confirmed only when payment is confirmed.',
      ],
    },
    {
      id: 'use',
      heading: '6. Acceptable use',
      body: [
        'Do not share your account, copy or redistribute test content, or use the service in a way that harms it or other users.',
      ],
    },
    {
      id: 'changes',
      heading: '7. Changes to the service and these terms',
      body: [
        'We may update packages, prices and these terms. Orders already placed keep the price and conditions shown at the time of purchase.',
      ],
    },
    {
      id: 'liability',
      heading: '8. Liability',
      body: ['The service is provided as described on the site. We do not guarantee any particular exam result.'],
    },
    {
      id: 'contact',
      heading: '9. Contact',
      body: ['Use the contact page for questions about these terms.'],
    },
  ],
}
