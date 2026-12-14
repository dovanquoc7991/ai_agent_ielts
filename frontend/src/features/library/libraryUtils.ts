import type { Translate } from '../../i18n/types'

export function formatDuration(minutes: number, t: Translate) {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (hours > 0 && remainingMinutes > 0) {
    return t('library.duration.hoursMinutes', { hours, minutes: remainingMinutes })
  }
  if (hours > 0) return t('library.duration.hours', { hours })
  return t('library.duration.minutes', { minutes })
}
