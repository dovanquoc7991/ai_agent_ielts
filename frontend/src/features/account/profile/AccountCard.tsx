import { AlertTriangle, Check } from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import { Card } from '../../../components/ui/Card'
import { Alert } from '../../../components/ui/Alert'
import { formatDate } from '../../../components/ui/RelativeTime'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { ResendButton } from '../../auth/ResendButton'
import { useResendVerification } from '../../auth/useResendVerification'

export function AccountCard({ headingLevel = 2 }: { headingLevel?: 2 | 3 | 4 }) {
  const Heading = `h${headingLevel}` as const
  const { user } = useAuth()
  const { t } = useT()
  const resend = useResendVerification()
  if (!user) return null
  return (
    <Card as="section" aria-labelledby="acc-heading" padding="lg">
      <div className="pcard">
        <Heading id="acc-heading">{t('profile.accountCard.title')}</Heading>
        <dl className="pcard__dl">
          <div>
            <dt>{t('profile.accountCard.email')}</dt>
            <dd>
              <span>{user.email}</span>
              {user.email_verified ? (
                <Badge tone="success" icon={<Check size={14} />}>
                  {t('profile.accountCard.verified')}
                </Badge>
              ) : (
                <Badge tone="warning" icon={<AlertTriangle size={14} />}>
                  {t('profile.accountCard.notVerified')}
                </Badge>
              )}
              {!user.email_verified && <ResendButton resend={resend} variant="secondary" size="sm" />}
            </dd>
          </div>
          {resend.status === 'error' && (
            <Alert tone="error">{t('profile.accountCard.resendFailed')}</Alert>
          )}
          <div>
            <dt>{t('profile.accountCard.memberSince')}</dt>
            <dd>
              <time dateTime={user.created_at}>{formatDate(user.created_at)}</time>
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  )
}
