import { FlaskConical } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'

/** The single place for test-mode copy (docs/design/commerce.md section 10). */
export function TestModeNotice({ variant = 'banner' }: { variant?: 'banner' | 'inline' | 'badge' }) {
  if (variant === 'badge') {
    return (
      <Badge tone="warning" size="sm" icon={<FlaskConical size={12} />}>
        Test
      </Badge>
    )
  }
  if (variant === 'inline') {
    return (
      <p className="test-note">
        <FlaskConical size={16} aria-hidden="true" /> No real payment is taken in test mode.
      </p>
    )
  }
  return (
    <Alert tone="warning" title="Test mode">
      No real payment is taken in test mode.
    </Alert>
  )
}
