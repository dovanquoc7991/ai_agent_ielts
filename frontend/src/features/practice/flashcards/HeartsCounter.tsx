import heartIcon from '../../../assets/dashboard/heart.svg'
import heartInfinityIcon from '../../../assets/dashboard/heart-infinity.svg'
import { useT } from '../../../i18n/i18nContext'
import { useMyPlan } from '../../plan/usePlan'

/** Hearts left today for the practice header (a heart and the number; an infinity heart on paid plans). Hidden until known. */
export function HeartsCounter() {
  const { t, formatNumber } = useT()
  const hearts = useMyPlan().data?.hearts
  if (!hearts) return null
  const { remaining } = hearts
  const unlimited = remaining === null
  const label = remaining === null
    ? t('nav.heartsUnlimited')
    : t('nav.heartsRemaining', { remaining: formatNumber(remaining), limit: formatNumber(hearts.daily_limit ?? remaining) })
  return (
    <span className="fcp__hearts" role="status" aria-label={label} title={label}>
      <img src={unlimited ? heartInfinityIcon : heartIcon} alt="" draggable={false} />
      {remaining !== null && <span aria-hidden="true">{formatNumber(remaining)}</span>}
    </span>
  )
}
