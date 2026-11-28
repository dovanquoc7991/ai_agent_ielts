import { EmptyState } from '../../components/ui/EmptyState'
import { useDocumentTitle } from '../useDocumentTitle'
import '../pages.css'

/** Placeholder until the business-reviewed legal drafts land (docs/DECISIONS.md #18). */
export function LegalStub({ title }: { title: string }) {
  useDocumentTitle(title)
  return (
    <div className="page">
      <h1>{title}</h1>
      <EmptyState title="This page is being prepared" description="Check back soon." headingLevel={2} />
    </div>
  )
}
