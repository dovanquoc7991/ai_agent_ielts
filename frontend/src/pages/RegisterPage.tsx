import { Alert } from '../components/ui/Alert'
import { useDocumentTitle } from './useDocumentTitle'
import './pages.css'

export default function RegisterPage() {
  useDocumentTitle('Register')
  return (
    <div className="page page--narrow">
      <h1>Register</h1>
      <Alert tone="info">Registration is not available yet.</Alert>
    </div>
  )
}
