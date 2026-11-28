import { EmptyState } from '../../components/ui/EmptyState'
import { Seo } from '../../seo'
import '../pages.css'

/** Placeholder until the business-reviewed legal drafts land (docs/DECISIONS.md #18). */
export function LegalStub({ title }: { title: string }) {
  return (
    <div className="page">
      <Seo title={title} noindex />
      <h1>{title}</h1>
      <EmptyState title="This page is being prepared" description="Check back soon." headingLevel={2} />
    </div>
  )
}
