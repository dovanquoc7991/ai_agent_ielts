import { useId, type ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button, type ButtonVariant } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cx } from '../../components/ui/cx'
import { Emoji } from '../../components/ui/Emoji'
import type { EmojiName } from '../../components/ui/emojiAssets'
import { useT } from '../../i18n/i18nContext'

export interface DashboardCardProps {
  /** Unique on the page; builds the heading id. */
  id: string
  emoji?: EmojiName
  title: string
  /** "sample": the block shows sample data; "soon": the feature is not available yet. */
  status?: 'sample' | 'soon'
  action?: ReactNode
  className?: string
  children: ReactNode
}

/** A dashboard home block: a Card section with an emoji + h2 header and optional status or action. */
export function DashboardCard({ id, emoji, title, status, action, className, children }: DashboardCardProps) {
  const { t } = useT()
  const headingId = `dh-${id}-title`
  return (
    <Card as="section" padding="lg" className={cx('dh-card', className)} aria-labelledby={headingId}>
      <div className="dh-card__head">
        {emoji && <Emoji name={emoji} size={28} className="dh-card__emoji" />}
        <h2 id={headingId} className="dh-card__title">
          {title}
        </h2>
        {status === 'sample' && <Badge className="dh-card__tag">{t('dashboardHome.sampleTag')}</Badge>}
        {status === 'soon' && (
          <Badge tone="accent" className="dh-card__tag">
            {t('dashboardHome.comingSoon')}
          </Badge>
        )}
        {action && <div className="dh-card__action">{action}</div>}
      </div>
      {children}
    </Card>
  )
}

export interface SoonButtonProps {
  children: ReactNode
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'lg'
  /** Accessible name when the visible text is not specific enough ("Continue" -> "Continue Test 4"). */
  label?: string
  className?: string
}

/**
 * An action whose page does not exist yet: focusable and announced as "Coming soon", but it does
 * nothing (same convention as the coming-soon nav items).
 */
export function SoonButton({ children, variant = 'secondary', size = 'sm', label, className }: SoonButtonProps) {
  const { t } = useT()
  const soonId = useId()
  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        aria-label={label}
        aria-disabled="true"
        aria-describedby={soonId}
        title={t('dashboardHome.comingSoon')}
      >
        {children}
      </Button>
      <span id={soonId} hidden>
        {t('dashboardHome.comingSoon')}
      </span>
    </>
  )
}
