import { NavLink } from 'react-router'
import { isApiError } from '../../../api'
import { Badge } from '../../../components/ui/Badge'
import { useT } from '../../../i18n/i18nContext'
import type { AdminPackStatus } from '../../../api'
import './adminVocab.css'

/** Link row shared by the admin vocabulary pages (the spell-pool page has no sub-navigation to extend). */
export function VocabAdminNav() {
  const { t } = useT()
  const links = [
    { to: '/admin/vocabulary', label: t('admin.vocabulary.nav.topics'), end: true },
    { to: '/admin/vocabulary/types', label: t('admin.vocabulary.nav.types'), end: false },
    { to: '/admin/spelling-practice', label: t('admin.vocabulary.nav.spelling'), end: true },
  ]
  return (
    <nav aria-label={t('admin.vocabulary.nav.label')}>
      <ul className="av-subnav">
        {links.map((l) => (
          <li key={l.to}>
            <NavLink to={l.to} end={l.end} className="av-subnav__link">
              {l.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** The English or the Vietnamese name by UI language; a missing Vietnamese name falls back to English. */
export function useLocalName() {
  const { locale } = useT()
  return (en: string | null | undefined, vi: string | null | undefined) => (locale === 'vi' ? vi || en || '' : en || vi || '')
}

/** Message key of each pack/station refusal reason. */
const REASON_KEYS = {
  duplicate_group: 'admin.vocabulary.errors.duplicate_group',
  duplicate_pack: 'admin.vocabulary.errors.duplicate_pack',
  duplicate_station: 'admin.vocabulary.errors.duplicate_station',
  duplicate_topic: 'admin.vocabulary.errors.duplicate_topic',
  pack_too_small: 'admin.vocabulary.errors.pack_too_small',
  topic_in_use: 'admin.vocabulary.errors.topic_in_use',
  word_in_pack: 'admin.vocabulary.errors.word_in_pack',
  word_not_in_station: 'admin.vocabulary.errors.word_not_in_station',
  pack_has_no_stations: 'admin.vocabulary.errors.pack_has_no_stations',
  rebalance_confirm_required: 'admin.vocabulary.errors.rebalance_confirm_required',
  station_confirm_required: 'admin.vocabulary.errors.station_confirm_required',
  invalid_order: 'admin.vocabulary.errors.invalid_order',
  invalid_station: 'admin.vocabulary.errors.invalid_station',
} as const

const DIFFICULTY_KEYS = {
  1: 'admin.vocabulary.packs.difficulty.d1',
  2: 'admin.vocabulary.packs.difficulty.d2',
  3: 'admin.vocabulary.packs.difficulty.d3',
  4: 'admin.vocabulary.packs.difficulty.d4',
  5: 'admin.vocabulary.packs.difficulty.d5',
} as const

/** The message key of a difficulty from 1 to 5 (anything else shows as 1). */
export const difficultyKey = (n: number) => DIFFICULTY_KEYS[(n >= 1 && n <= 5 ? n : 1) as keyof typeof DIFFICULTY_KEYS]

type PackReason = keyof typeof REASON_KEYS

/** The reason of an API refusal when it is one of the pack/station reasons. */
export function packReason(error: unknown): PackReason | undefined {
  return isApiError(error) && error.reason && error.reason in REASON_KEYS ? (error.reason as PackReason) : undefined
}

/** A number the server added to a refusal (`learners_started`, `stations_count`). */
export function errorCount(error: unknown, key: 'learners_started' | 'stations_count'): number {
  const data = isApiError(error) ? error.data : null
  const n = typeof data === 'object' && data !== null ? (data as Record<string, unknown>)[key] : undefined
  return typeof n === 'number' ? n : 0
}

/** Friendly text for a failed pack, station or word request. */
export function useErrorText() {
  const { t } = useT()
  return (error: unknown): string => {
    const reason = packReason(error)
    if (!reason) return t('admin.vocabulary.errors.unknown')
    const data = isApiError(error) && typeof error.data === 'object' && error.data !== null ? (error.data as Record<string, unknown>) : {}
    const station = typeof data.station === 'object' && data.station !== null ? (data.station as { title?: string }).title : ''
    return t(REASON_KEYS[reason], {
      station: station ?? '',
      count: errorCount(error, 'learners_started') || errorCount(error, 'stations_count'),
    })
  }
}

const STATUS_TONE = { DRAFT: 'neutral', PUBLISHED: 'success', ARCHIVED: 'warning' } as const

export function PackStatusBadge({ status }: { status: AdminPackStatus }) {
  const { t } = useT()
  return (
    <Badge tone={STATUS_TONE[status]} size="md">
      {t(`admin.vocabulary.packs.status.${status}`)}
    </Badge>
  )
}

/** Five dots and the text label: never the dots alone. */
export function Difficulty({ value }: { value: number }) {
  const { t } = useT()
  return (
    <span className="av-diff">
      <span className="av-diff__dots" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n <= value ? 'is-on' : undefined} />
        ))}
      </span>
      {t(difficultyKey(value))}
    </span>
  )
}
