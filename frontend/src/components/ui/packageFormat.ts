import type { ApiPackage, PackageType } from '../../api'

const TYPE_LABELS: Record<PackageType, string> = {
  TEST_QUANTITY: 'Quantity',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  HYBRID: 'Hybrid',
}

/** Longer labels used inside filter controls. */
export const TYPE_FILTER_LABELS: Record<PackageType, string> = {
  TEST_QUANTITY: 'Test quantity',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  HYBRID: 'Hybrid',
}

export function typeLabel(type: PackageType): string {
  return TYPE_LABELS[type] ?? type
}

const UNIT_WORD = { DAY: 'day', MONTH: 'month', YEAR: 'year' } as const

/** "1 month", "3 months". */
export function formatDuration(value: number, unit: keyof typeof UNIT_WORD): string {
  const word = UNIT_WORD[unit] ?? String(unit).toLowerCase()
  return `${value} ${word}${value === 1 ? '' : 's'}`
}

export function formatValidity(validity: ApiPackage['validity']): string {
  if (!validity) return 'No expiry'
  return `Valid for ${formatDuration(validity.value, validity.unit)}`
}

export function formatTests(pkg: Pick<ApiPackage, 'tests_total' | 'unlimited_tests'>): string {
  if (pkg.unlimited_tests) return 'Unlimited tests'
  if (pkg.tests_total == null) return ''
  return `${pkg.tests_total} test${pkg.tests_total === 1 ? '' : 's'}`
}

/** Human summary built only from API fields, e.g. "20 tests, Valid for 1 month". */
export function entitlementSummary(pkg: ApiPackage): string {
  return [formatTests(pkg), formatValidity(pkg.validity)].filter(Boolean).join(', ')
}
