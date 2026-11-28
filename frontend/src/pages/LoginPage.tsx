import { Alert } from '../components/ui/Alert'
import { useDocumentTitle } from './useDocumentTitle'
import './pages.css'

export default function LoginPage() {
  useDocumentTitle('Log in')
  return (
    <div className="page page--narrow">
      <h1>Log in</h1>
      <Alert tone="info">Sign-in is not available yet.</Alert>
    </div>
  )
}
