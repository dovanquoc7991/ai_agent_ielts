import { LegalPage } from './LegalPage'

const SECTIONS = ['who', 'collect', 'purpose', 'visible', 'share', 'retention', 'rights', 'children', 'security', 'changes'] as const

/** Raise `legal.terms_version` (backend) when a change means learners must accept again. */
export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      path="/privacy-policy"
      title="privacyPolicy.title"
      lead="privacyPolicy.lead"
      updated="privacyPolicy.updated"
      sections={SECTIONS.map((s) => ({ title: `privacyPolicy.${s}Title` as const, text: `privacyPolicy.${s}Text` as const }))}
    />
  )
}
