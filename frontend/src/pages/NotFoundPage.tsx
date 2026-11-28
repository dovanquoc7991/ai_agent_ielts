import { NotFoundState } from '../router/ErrorBoundaries'
import { useDocumentTitle } from './useDocumentTitle'
import './pages.css'

export default function NotFoundPage() {
  useDocumentTitle('Page not found')
  return (
    <div className="page">
      <NotFoundState />
    </div>
  )
}
