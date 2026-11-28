import type { LegalDocument } from './types'

/** Neutral draft, to be reviewed by the business (docs/DECISIONS.md #18). */
export const privacy: LegalDocument = {
  title: 'Privacy Policy',
  seoDescription: 'How {site_name} collects and uses personal information.',
  sections: [
    {
      id: 'introduction',
      heading: '1. Introduction',
      body: ['This policy explains what personal information {site_name} collects and how it is used.'],
    },
    {
      id: 'collect',
      heading: '2. Information we collect',
      body: [
        'Account details (name, email), order and payment records, and messages you send through the contact form. Technical data needed to run the site, such as a session cookie while you are logged in.',
      ],
    },
    {
      id: 'use',
      heading: '3. How we use it',
      body: [
        'To create and manage your account, process orders and activate packages, respond to your messages, and keep the service secure.',
      ],
    },
    {
      id: 'device',
      heading: '4. Your preferences on this device',
      body: ["Your theme choice (light, dark or system) is saved in your browser's local storage on your device."],
    },
    {
      id: 'sharing',
      heading: '5. Sharing',
      body: [
        'We share information only with providers needed to operate the service, such as payment and email providers, or where the law requires it.',
      ],
    },
    {
      id: 'retention',
      heading: '6. Retention',
      body: [
        'We keep information for as long as needed for the purposes above and for legal and accounting needs.',
      ],
    },
    {
      id: 'rights',
      heading: '7. Your rights',
      body: [
        'You can ask to access, correct or delete your personal information, subject to legal requirements. Contact us to make a request.',
      ],
    },
    {
      id: 'security',
      heading: '8. Security',
      body: ['We take reasonable measures to protect information, but no system is completely secure.'],
    },
    {
      id: 'changes',
      heading: '9. Changes and contact',
      body: ['We may update this policy. Questions can be sent through the contact page.'],
    },
  ],
}
