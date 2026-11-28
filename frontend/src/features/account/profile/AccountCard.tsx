import { AlertTriangle, Check } from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import { Card } from '../../../components/ui/Card'
import { Alert } from '../../../components/ui/Alert'
import { formatDate } from '../../../components/ui/RelativeTime'
import { useAuth } from '../../auth/authContext'
import { ResendButton } from '../../auth/ResendButton'
import { useResendVerification } from '../../auth/useResendVerification'

export function AccountCard() {
  const { user } = useAuth()
  const resend = useResendVerification()
  if (!user) return null
  return (
    <Card as="section" aria-labelledby="acc-heading" padding="lg">
      <div className="pcard">
        <h2 id="acc-heading">Account</h2>
        <dl className="pcard__dl">
          <div>
            <dt>Email</dt>
            <dd>
              <span>{user.email}</span>
              {user.email_verified ? (
                <Badge tone="success" icon={<Check size={14} />}>
                  Verified
                </Badge>
              ) : (
                <Badge tone="warning" icon={<AlertTriangle size={14} />}>
                  Not verified
                </Badge>
              )}
              {!user.email_verified && <ResendButton resend={resend} variant="secondary" size="sm" />}
            </dd>
          </div>
          {resend.status === 'error' && (
            <Alert tone="error">We couldn&apos;t send the email. Please try again.</Alert>
          )}
          <div>
            <dt>Member since</dt>
            <dd>
              <time dateTime={user.created_at}>{formatDate(user.created_at)}</time>
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  )
}
