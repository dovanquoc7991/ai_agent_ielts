import { LegalPage } from './LegalPage'

const SECTIONS = ['account', 'conduct', 'public', 'paid', 'content', 'suspend', 'changes'] as const

/** Raise `legal.terms_version` (backend) when a change means learners must accept again. */
export default function TermsPage() {
  return (
    <LegalPage
      path="/terms"
      title="termsOfUse.title"
      lead="termsOfUse.lead"
      updated="termsOfUse.updated"
      sections={SECTIONS.map((s) => ({ title: `termsOfUse.${s}Title` as const, text: `termsOfUse.${s}Text` as const }))}
    />
  )
}
