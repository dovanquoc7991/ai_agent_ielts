import { isApiError, type BundleCountGroup, type BundleCounts, type BundleItem } from '../../api'
import type { Locale, MessageKey, Translate } from '../../i18n/types'
import { MODE_KEY, SKILL_KEY } from '../exams/labels'

const ERROR_KEY = {
  bundle_already_owned: 'bundles.errors.bundle_already_owned',
  trial_already_claimed: 'bundles.errors.trial_already_claimed',
  bundle_not_free: 'bundles.errors.bundle_not_free',
  bundle_is_free: 'bundles.errors.bundle_is_free',
  bundle_needs_items: 'bundles.errors.bundle_needs_items',
  bundle_not_publishable: 'bundles.errors.bundle_not_publishable',
  bundle_required: 'bundles.errors.bundle_required',
  payment_provider_unavailable: 'bundles.errors.payment_provider_unavailable',
  email_verification_required: 'bundles.errors.email_verification_required',
} as const satisfies Record<string, MessageKey>

/** Translated text of a refused bundle request, chosen by the machine-readable `reason` (never the English message). */
export function bundleErrorText(t: Translate, err: unknown): string {
  if (isApiError(err) && err.reason && err.reason in ERROR_KEY) return t(ERROR_KEY[err.reason as keyof typeof ERROR_KEY])
  return t('bundles.errors.generic')
}

/** `issues[]` of a 409 `bundle_not_publishable` (server text, shown as a list under the translated message). */
export function publishIssues(err: unknown): string[] {
  const data = isApiError(err) ? (err.data as { issues?: unknown } | undefined) : undefined
  return Array.isArray(data?.issues) ? data.issues.filter((i): i is string => typeof i === 'string') : []
}

/** The title or description in the UI language (Vietnamese falls back to English when empty). */
export const pick = (locale: Locale, en: string | null | undefined, vi: string | null | undefined): string =>
  (locale === 'vi' ? vi || en : en || vi) ?? ''

/** Counts items by skill, kind and part: the source of "20 Reading Part 1 tests" (item lists only). */
export function groupsOf(items: Pick<BundleItem, 'skill' | 'kind' | 'part_number'>[]): BundleCountGroup[] {
  const map = new Map<string, BundleCountGroup>()
  for (const i of items) {
    const key = `${i.kind}|${i.skill ?? ''}|${i.kind === 'PART_TEST' ? (i.part_number ?? '') : ''}`
    const g = map.get(key)
    if (g) g.count += 1
    else map.set(key, { skill: i.skill, kind: i.kind, part_number: i.kind === 'PART_TEST' ? i.part_number : null, count: 1 })
  }
  return [...map.values()]
}

export function groupLabel(t: Translate, g: BundleCountGroup): string {
  const skill = g.skill ? t(SKILL_KEY[g.skill]) : ''
  if (g.kind === 'FULL_MOCK') return t('bundles.group.full', { count: g.count })
  if (g.kind === 'SKILL_TEST') return t('bundles.group.skill', { count: g.count, skill })
  return g.part_number !== null
    ? t('bundles.group.part', { count: g.count, skill, part: g.part_number })
    : t('bundles.group.partAny', { count: g.count, skill })
}

export const daysLabel = (t: Translate, n: number) => (n === 1 ? t('bundles.day') : t('bundles.days', { count: n }))
export const testsLabel = (t: Translate, n: number) => (n === 1 ? t('bundles.testsCountOne') : t('bundles.testsCount', { count: n }))

/** Breakdown lines from the API counts: the total, then skills, then part/full tests (zero parts are left out). */
export function countLines(t: Translate, total: number, counts: BundleCounts | undefined): string[] {
  const lines = [testsLabel(t, total)]
  if (!counts) return lines
  const skills = [
    counts.reading > 0 ? t('bundles.counts.reading', { count: counts.reading }) : '',
    counts.listening > 0 ? t('bundles.counts.listening', { count: counts.listening }) : '',
  ].filter(Boolean)
  const kinds = [
    counts.part_tests > 0 ? t('bundles.counts.partTests', { count: counts.part_tests }) : '',
    counts.full_tests > 0 ? t('bundles.counts.fullTests', { count: counts.full_tests }) : '',
  ].filter(Boolean)
  if (skills.length > 0) lines.push(skills.join(' · '))
  if (kinds.length > 0) lines.push(kinds.join(' · '))
  return lines
}

export const itemKindLabel = (t: Translate, i: Pick<BundleItem, 'kind' | 'part_number'>): string =>
  i.kind === 'PART_TEST' ? (i.part_number !== null ? t('bundles.itemKind.part', { part: i.part_number }) : t('bundles.itemKind.partAny')) : t(MODE_KEY[i.kind])
