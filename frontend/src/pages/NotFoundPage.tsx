import { NotFoundState } from '../router/ErrorBoundaries'
import { Seo } from '../seo'
import './pages.css'

export default function NotFoundPage() {
  return (
    <div className="page">
      <Seo title="Page not found" noindex canonicalPath={false} />
      <NotFoundState />
    </div>
  )
}
