import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ChevronDown, KeyRound, Link2, Mail, MonitorSmartphone, Pencil, Phone, Trash2 } from 'lucide-react'
import {
  getSessions,
  getSocialAccounts,
  queryKeys,
  SOCIAL_PROVIDER_NAMES,
  SOCIAL_PROVIDERS,
  useSocialProviders,
} from '../../../api'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { AccountCard } from './AccountCard'
import { ConnectedAccountsCard } from './ConnectedAccountsCard'
import { PasswordCard } from './PasswordCard'
import { SessionsCard } from './SessionsCard'

type RowTone = 'info' | 'teal' | 'warning' | 'pink' | 'neutral' | 'danger'

interface RowProps {
  tone: RowTone
  icon: ReactNode
  label: string
  meta: ReactNode
  /** Button at the end of the row (not used by expandable rows). */
  action?: ReactNode
}

function Row({ tone, icon, label, meta, action }: RowProps) {
  return (
    <li className="profile-row">
      <div className="profile-row__main">
        <RowText tone={tone} icon={icon} label={label} meta={meta} />
        {action}
      </div>
    </li>
  )
}

function RowText({ tone, icon, label, meta }: Omit<RowProps, 'action'>) {
  return (
    <>
      <span className={`profile-row__icon profile-row__icon--${tone}`} aria-hidden="true">
        {icon}
      </span>
      <div className="profile-row__text">
        <span className={tone === 'danger' ? 'profile-row__label profile-row__label--danger' : 'profile-row__label'}>{label}</span>
        <span className="profile-row__meta">{meta}</span>
      </div>
    </>
  )
}

interface ExpandRowProps extends Omit<RowProps, 'action'> {
  actionLabel: string
  /** Keep the content mounted while collapsed (a form whose typed values must survive). */
  keepMounted?: boolean
  /** The pill, for cards that return focus to it (e.g. after signing out a device). */
  pillRef?: RefObject<HTMLButtonElement | null>
  children: ReactNode
}

/** A row whose pill button shows an existing profile card below it. */
function ExpandRow({ actionLabel, keepMounted = false, pillRef, children, ...text }: ExpandRowProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return (
    <li className="profile-row">
      <div className="profile-row__main">
        <RowText {...text} />
        <button
          ref={pillRef}
          type="button"
          className="profile-pill"
          aria-expanded={open}
          aria-controls={open || keepMounted ? panelId : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          {actionLabel}
          <ChevronDown size={16} aria-hidden="true" className="profile-pill__chev" />
        </button>
      </div>
      {(open || keepMounted) && (
        <div id={panelId} className="profile-row__panel" hidden={!open}>
          {children}
        </div>
      )}
    </li>
  )
}

/**
 * "Account" in the profile: one bordered list of rows. Password, connected accounts, sessions and
 * account details expand the existing cards in place.
 */
export function AccountSection({
  headingLevel,
  onEditPhone,
  onPasswordDirty,
}: {
  /** Level of the "Account" heading; the expanded cards use the next level. */
  headingLevel: 2 | 3
  onEditPhone: () => void
  onPasswordDirty: (dirty: boolean) => void
}) {
  const { t } = useT()
  const { user } = useAuth()
  const sessionsPill = useRef<HTMLButtonElement>(null)
  if (!user) return null
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const cardLevel = headingLevel === 2 ? 3 : 4
  return (
    <section className="profile-block" aria-labelledby="profile-account-title">
      <div className="profile-block__head">
        <Heading id="profile-account-title">{t('profile.account.title')}</Heading>
      </div>
      <ul className="profile-rows" role="list">
        <Row
          tone="info"
          icon={<Mail size={18} />}
          label={t('profile.account.email')}
          meta={
            <>
              <span className="profile-row__value">
                {user.email}
                {!user.email_verified && (
                  <Badge tone="warning" size="sm" icon={<AlertTriangle size={12} />}>
                    {t('profile.accountCard.notVerified')}
                  </Badge>
                )}
              </span>
              <span>{t('profile.account.emailHint')}</span>
            </>
          }
        />
        <Row
          tone="teal"
          icon={<Phone size={18} />}
          label={t('profile.account.phone')}
          meta={<span className="profile-row__value">{user.phone ?? t('profile.account.noPhone')}</span>}
          action={
            <Button variant="ghost" size="sm" iconOnly className="profile-icon-btn" aria-label={t('profile.account.editPhone')} onClick={onEditPhone}>
              <Pencil size={18} aria-hidden="true" />
            </Button>
          }
        />
        <ExpandRow
          tone="warning"
          icon={<KeyRound size={18} />}
          label={t('profile.account.password')}
          meta={t('profile.account.passwordHint')}
          actionLabel={t('profile.account.changePassword')}
          keepMounted
        >
          <PasswordCard headingLevel={cardLevel} onDirtyChange={onPasswordDirty} />
        </ExpandRow>
        {user.role !== 'ADMIN' && <ConnectedRow cardLevel={cardLevel} />}
        <ExpandRow
          tone="neutral"
          icon={<MonitorSmartphone size={18} />}
          label={t('profile.account.sessions')}
          meta={<SessionsSummary />}
          actionLabel={t('profile.account.view')}
          pillRef={sessionsPill}
        >
          <SessionsCard headingLevel={cardLevel} returnFocusRef={sessionsPill} />
        </ExpandRow>
        <ExpandRow
          tone="danger"
          icon={<Trash2 size={18} />}
          label={t('profile.account.delete')}
          meta={t('profile.account.deleteHint')}
          actionLabel={t('profile.account.view')}
        >
          <AccountCard headingLevel={cardLevel} />
          <Button variant="secondary" size="sm" to="/contact">
            {t('profile.account.contactSupport')}
          </Button>
        </ExpandRow>
      </ul>
    </section>
  )
}

/** Same visibility rule as ConnectedAccountsCard: only when a provider is configured or already linked. */
function ConnectedRow({ cardLevel }: { cardLevel: 3 | 4 }) {
  const { t } = useT()
  const pill = useRef<HTMLButtonElement>(null)
  const configured = useSocialProviders()
  const query = useQuery({
    queryKey: queryKeys.me.socialAccounts,
    queryFn: ({ signal }) => getSocialAccounts(signal).then((r) => r.data),
    staleTime: 0,
  })
  const linked = query.data ?? []
  const providers = SOCIAL_PROVIDERS.filter((p) => configured.includes(p) || linked.some((a) => a.provider === p))
  if (providers.length === 0) return null
  const names = linked.map((a) => SOCIAL_PROVIDER_NAMES[a.provider]).join(', ')
  return (
    <ExpandRow
      tone="pink"
      icon={<Link2 size={18} />}
      label={t('profile.account.connected')}
      meta={query.isPending ? '' : names || t('profile.account.connectedNone')}
      actionLabel={t('profile.account.manage')}
      pillRef={pill}
    >
      <ConnectedAccountsCard headingLevel={cardLevel} returnFocusRef={pill} />
    </ExpandRow>
  )
}

function SessionsSummary() {
  const { t } = useT()
  const query = useQuery({
    queryKey: queryKeys.me.sessions,
    queryFn: ({ signal }) => getSessions(signal).then((r) => r.data),
    staleTime: 0,
  })
  if (!query.data) return null
  return <>{t('profile.account.sessionsCount', { count: query.data.length })}</>
}
