import { useToastOptional } from '../../components/ui/toastContext'
import { createElement } from 'react'
import heartIcon from '../../assets/dashboard/heart.svg'
import { useT } from '../../i18n/i18nContext'

/** A heart notice is not a reward: it ignores the reward pop-up switch. 4 seconds, polite, dismissible. */
const NOTICE_MS = 4000

/** The balance a restore result already announced, so the time-based notice does not announce it twice. */
let announced: { remaining: number; at: number } | null = null
export const consumeAnnounced = (remaining: number): boolean => {
  const hit = announced !== null && announced.remaining === remaining && Date.now() - announced.at < 30_000
  announced = null
  return hit
}

export function useHeartNotice() {
  const toast = useToastOptional()
  const { t, formatNumber } = useT()
  return (kind: 'restored' | 'back', remaining: number, limit: number) => {
    if (kind === 'restored') announced = { remaining, at: Date.now() }
    toast.success(t('heartRestore.noticeBalance', { remaining: formatNumber(remaining), limit: formatNumber(limit) }), {
      id: 'heart-notice',
      title: t(kind === 'restored' ? 'heartRestore.noticeRestored' : 'heartRestore.noticeBack'),
      icon: createElement('img', { className: 'heart-toast-icon', src: heartIcon, alt: '', draggable: false }),
      duration: NOTICE_MS,
    })
  }
}
