import type { ApiPackage, ValidityUnit } from '../../api'
import { formatDuration } from '../../components/ui/packageFormat'
import type { PackageFilters } from './filters'

export interface SelectChoice {
  value: string
  label: string
}

export interface FilterOptions {
  status: 'pending' | 'error' | 'ready'
  validity: SelectChoice[]
  tests: SelectChoice[]
  hasUnlimited: boolean
}

export const EMPTY_OPTIONS: FilterOptions = { status: 'pending', validity: [], tests: [], hasUnlimited: false }

const UNIT_RANK: Record<ValidityUnit, number> = { DAY: 0, MONTH: 1, YEAR: 2 }

export const validityKey = (unit: ValidityUnit, value: number) => `${unit}:${value}`

export function validityChoice(unit: ValidityUnit, value: number): SelectChoice {
  return { value: validityKey(unit, value), label: formatDuration(value, unit) }
}

export const testsLabel = (n: number) => `${n} test${n === 1 ? '' : 's'}`

/** Builds option lists from an unfiltered package fetch. Never invents values. */
export function deriveOptions(packages: ApiPackage[]): FilterOptions {
  const pairs = new Map<string, { unit: ValidityUnit; value: number }>()
  const tests = new Set<number>()
  let hasUnlimited = false
  for (const p of packages) {
    if (p.validity) pairs.set(validityKey(p.validity.unit, p.validity.value), p.validity)
    if (p.unlimited_tests) hasUnlimited = true
    else if (p.tests_total != null) tests.add(p.tests_total)
  }
  const validity = [...pairs.values()]
    .sort((a, b) => UNIT_RANK[a.unit] - UNIT_RANK[b.unit] || a.value - b.value)
    .map((v) => validityChoice(v.unit, v.value))
  const testChoices = [...tests].sort((a, b) => a - b).map((n) => ({ value: String(n), label: testsLabel(n) }))
  return { status: 'ready', validity, tests: testChoices, hasUnlimited }
}

/** Validity select value for the current filters ('' = any). */
export function currentValidity(f: Pick<PackageFilters, 'validityUnit' | 'validityValue'>): string {
  return f.validityUnit && f.validityValue !== undefined ? validityKey(f.validityUnit, f.validityValue) : ''
}

/** Options for the validity control, always including the currently selected value so URLs round-trip. */
export function validityChoices(options: FilterOptions, f: PackageFilters): SelectChoice[] {
  const current = currentValidity(f)
  const list = [...options.validity]
  if (current && f.validityUnit && f.validityValue !== undefined && !list.some((o) => o.value === current)) {
    list.push(validityChoice(f.validityUnit, f.validityValue))
  }
  return list
}

export function patchForValidity(value: string): Partial<PackageFilters> {
  const [unit, raw] = value.split(':')
  if (!value || !unit || !raw) return { validityUnit: undefined, validityValue: undefined }
  return { validityUnit: unit as ValidityUnit, validityValue: Number(raw) }
}

/** Tests control value: '' any, 'unlimited', 'N' exact count, 'custom' for other URL-provided ranges. */
export function currentTests(f: PackageFilters): string {
  if (f.unlimited === true) return 'unlimited'
  if (f.testsMin !== undefined && f.testsMin === f.testsMax) return String(f.testsMin)
  if (f.unlimited === false || f.testsMin !== undefined || f.testsMax !== undefined) return 'custom'
  return ''
}

function customLabel(f: PackageFilters): string {
  if (f.testsMin !== undefined && f.testsMax !== undefined) return `${f.testsMin} to ${f.testsMax} tests`
  if (f.testsMin !== undefined) return `${f.testsMin} or more tests`
  if (f.testsMax !== undefined) return `Up to ${f.testsMax} tests`
  return 'Limited tests only'
}

/** Includes "Any number", derived counts, "Unlimited", and the current custom selection if any. */
export function testsChoices(options: FilterOptions, f: PackageFilters): SelectChoice[] {
  const list: SelectChoice[] = [{ value: '', label: 'Any number' }, ...options.tests]
  const current = currentTests(f)
  if (current && current !== 'unlimited' && current !== 'custom' && !list.some((o) => o.value === current)) {
    list.push({ value: current, label: testsLabel(Number(current)) })
  }
  if (options.hasUnlimited || current === 'unlimited') list.push({ value: 'unlimited', label: 'Unlimited' })
  if (current === 'custom') list.push({ value: 'custom', label: customLabel(f) })
  return list
}

export function patchForTests(value: string, current: PackageFilters): Partial<PackageFilters> {
  if (value === '') return { unlimited: undefined, testsMin: undefined, testsMax: undefined }
  if (value === 'unlimited') return { unlimited: true, testsMin: undefined, testsMax: undefined }
  if (value === 'custom') return { unlimited: current.unlimited, testsMin: current.testsMin, testsMax: current.testsMax }
  const n = Number(value)
  return { unlimited: undefined, testsMin: n, testsMax: n }
}
