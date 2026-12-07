import type { AdminPackage, AdminPackageBody, ApiPackage, PackageStatus, PackageTier, PackageType, ValidityUnit } from '../../api'
import { discountPercent, fromMinor, toMinor } from './money'

export interface FeatureDraft {
  /** Local key only, never sent. */
  uid: string
  label: string
  feature_key: string | null
  is_highlight: boolean
}

export interface PackageFormValues {
  name: string
  slug: string
  short_description: string
  description: string
  usage_restrictions: string
  meta_title: string
  meta_description: string
  type: PackageType
  /** Plan tier the subscription grants (ADR-018); '' until chosen. */
  tier: PackageTier | ''
  /** Major units as typed ("49.00"). */
  price: string
  original_price: string
  tests_total: string
  unlimited_tests: boolean
  validity_value: string
  validity_unit: ValidityUnit
  expires_with_duration: boolean
  status: PackageStatus
  is_featured: boolean
  display_order: string
  max_quantity_per_order: string
  features: FeatureDraft[]
}

/** Only subscriptions are sold (ADR-018); credit and hybrid packages are legacy. */
export const TYPE_OPTIONS: { value: PackageType; label: string }[] = [
  { value: 'MONTHLY', label: 'Monthly subscription' },
  { value: 'YEARLY', label: 'Yearly subscription' },
]

/** Label of a legacy type, shown only while editing an old package (it must be changed before saving). */
export const LEGACY_TYPE_LABELS: Partial<Record<PackageType, string>> = {
  TEST_QUANTITY: 'Test quantity (no longer sold)',
  HYBRID: 'Hybrid (no longer sold)',
}

export const TIER_OPTIONS: { value: PackageTier; label: string }[] = [
  { value: 'PLUS', label: 'Plus' },
  { value: 'PREMIUM', label: 'Premium' },
]

export const UNIT_OPTIONS: { value: ValidityUnit; label: string }[] = [
  { value: 'DAY', label: 'Days' },
  { value: 'MONTH', label: 'Months' },
  { value: 'YEAR', label: 'Years' },
]

export const isSubscription = (t: PackageType) => t === 'MONTHLY' || t === 'YEARLY'

let uidCounter = 0
export const newUid = () => `f${++uidCounter}`

export function emptyValues(): PackageFormValues {
  return {
    name: '',
    slug: '',
    short_description: '',
    description: '',
    usage_restrictions: '',
    meta_title: '',
    meta_description: '',
    type: 'MONTHLY',
    tier: '',
    price: '',
    original_price: '',
    tests_total: '',
    unlimited_tests: false,
    validity_value: '',
    validity_unit: 'MONTH',
    expires_with_duration: true,
    status: 'DRAFT',
    is_featured: false,
    display_order: '0',
    max_quantity_per_order: '1',
    features: [],
  }
}

export function fromPackage(p: AdminPackage, currency: string): PackageFormValues {
  return {
    name: p.name,
    slug: p.slug,
    short_description: p.short_description,
    description: p.description ?? '',
    usage_restrictions: p.usage_restrictions ?? '',
    meta_title: p.meta_title ?? '',
    meta_description: p.meta_description ?? '',
    type: p.type,
    tier: p.tier ?? '',
    price: fromMinor(p.price.amount, currency),
    original_price: p.original_price ? fromMinor(p.original_price.amount, currency) : '',
    tests_total: p.tests_total === null ? '' : String(p.tests_total),
    unlimited_tests: p.unlimited_tests,
    validity_value: p.validity ? String(p.validity.value) : '',
    validity_unit: p.validity?.unit ?? 'MONTH',
    expires_with_duration: p.expires_with_duration,
    status: p.status,
    is_featured: p.is_featured,
    display_order: String(p.display_order),
    max_quantity_per_order: String(p.max_quantity_per_order ?? 1),
    features: [...p.features]
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((f) => ({ uid: newUid(), label: f.label, feature_key: f.feature_key, is_highlight: f.is_highlight })),
  }
}

/** The server forces these for subscriptions; the form shows them as fixed. */
export function applyTypeRules(v: PackageFormValues): PackageFormValues {
  if (!isSubscription(v.type)) return v
  return {
    ...v,
    unlimited_tests: true,
    tests_total: '',
    validity_unit: v.type === 'MONTHLY' ? 'MONTH' : 'YEAR',
    max_quantity_per_order: '1',
    expires_with_duration: true,
  }
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

const isInt = (s: string) => /^\d+$/.test(s.trim())

const VALIDITY_CAP: Record<ValidityUnit, number> = { DAY: 3650, MONTH: 120, YEAR: 10 }

export type PackageErrors = Partial<Record<string, string>>

/** Client-side mirror of the package rules (subscriptions only, ADR-018). The server stays authoritative. */
export function validatePackage(v: PackageFormValues, currency: string): PackageErrors {
  const e: PackageErrors = {}
  const name = v.name.trim()
  if (name.length < 2) e.name = 'Enter a name of at least 2 characters.'
  else if (name.length > 160) e.name = 'Name must be 160 characters or fewer.'
  if (v.slug.trim() !== '' && !/^[a-z0-9-]+$/.test(v.slug.trim())) e.slug = 'Use lowercase letters, numbers and hyphens only.'
  const short = v.short_description.trim()
  if (short.length < 2) e.short_description = 'Enter a short description.'
  else if (short.length > 300) e.short_description = 'Short description must be 300 characters or fewer.'

  const price = toMinor(v.price, currency)
  if (v.price.trim() === '') e.price = 'Enter a price.'
  else if (price === null) e.price = 'Enter a valid amount, for example 49.00.'
  else if (v.status === 'ACTIVE' && price <= 0) e.price = 'An active package needs a price above 0.'

  if (v.original_price.trim() !== '') {
    const orig = toMinor(v.original_price, currency)
    if (orig === null) e.original_price = 'Enter a valid amount, for example 79.00.'
    else if (price !== null && orig <= price) e.original_price = 'Original price must be higher than the price.'
  }

  if (!isSubscription(v.type)) e.type = 'Choose Monthly or Yearly. Credit and hybrid packages are no longer sold.'
  if (v.tier === '') e.tier = 'Choose the plan this subscription grants.'
  if (v.validity_value.trim() === '') e.validity_value = 'Enter how long access lasts.'
  else {
    const n = Number(v.validity_value)
    // Server caps per unit (entitlement dates must stay below the 2038 TIMESTAMP limit).
    const cap = VALIDITY_CAP[v.validity_unit]
    if (!isInt(v.validity_value) || n < 1 || n > cap) e.validity_value = `Enter a whole number from 1 to ${cap}.`
  }
  if (v.display_order.trim() !== '' && !isInt(v.display_order)) e.display_order = 'Enter a whole number of 0 or more.'
  if (v.features.length > 30) e.features = 'Add at most 30 features.'
  if (v.features.some((f) => f.label.length > 120)) e.features = 'Each feature must be 120 characters or fewer.'
  return e
}

const orNull = (s: string) => (s.trim() === '' ? null : s.trim())

/** Builds the request body. Fields hidden by the type are cleared (subscriptions: unlimited, 1 per order). */
export function toBody(raw: PackageFormValues, currency: string): AdminPackageBody {
  const v = applyTypeRules(raw)
  const sub = isSubscription(v.type)
  const hasValidity = v.validity_value.trim() !== ''
  const body: AdminPackageBody = {
    name: v.name.trim(),
    short_description: v.short_description.trim(),
    description: orNull(v.description),
    usage_restrictions: orNull(v.usage_restrictions),
    meta_title: orNull(v.meta_title),
    meta_description: orNull(v.meta_description),
    type: v.type,
    ...(v.tier !== '' ? { tier: v.tier } : {}),
    price_amount: toMinor(v.price, currency) ?? 0,
    original_price_amount: v.original_price.trim() === '' ? null : toMinor(v.original_price, currency),
    unlimited_tests: sub ? true : v.unlimited_tests,
    tests_total: sub || v.unlimited_tests ? null : Number(v.tests_total),
    validity_value: hasValidity ? Number(v.validity_value) : null,
    validity_unit: hasValidity ? v.validity_unit : null,
    expires_with_duration: hasValidity ? v.expires_with_duration : false,
    status: v.status,
    is_featured: v.is_featured,
    display_order: v.display_order.trim() === '' ? 0 : Number(v.display_order),
    max_quantity_per_order: sub ? 1 : Number(v.max_quantity_per_order),
    features: v.features
      .filter((f) => f.label.trim() !== '')
      .map((f) => ({ label: f.label.trim(), feature_key: f.feature_key, is_highlight: f.is_highlight })),
  }
  if (v.slug.trim() !== '') body.slug = v.slug.trim()
  return body
}

/** Package in the public API shape built from the form, for the live PackageCard preview. */
export function previewPackage(raw: PackageFormValues, currency: string): ApiPackage {
  const v = applyTypeRules(raw)
  const price = toMinor(v.price, currency) ?? 0
  const orig = v.original_price.trim() === '' ? null : toMinor(v.original_price, currency)
  const validityN = Number(v.validity_value)
  const hasValidity = isInt(v.validity_value) && validityN > 0
  return {
    id: 0,
    slug: v.slug || slugify(v.name) || 'package',
    name: v.name.trim() || 'Package name',
    short_description: v.short_description.trim(),
    type: v.type,
    tier: v.tier === '' ? null : v.tier,
    price: { amount: price, currency },
    original_price: orig !== null && orig > price ? { amount: orig, currency } : null,
    discount_percent: orig !== null ? discountPercent(price, orig) : null,
    tests_total: v.unlimited_tests || isSubscription(v.type) || !isInt(v.tests_total) ? null : Number(v.tests_total),
    unlimited_tests: isSubscription(v.type) || v.unlimited_tests,
    validity: hasValidity ? { value: validityN, unit: v.validity_unit } : null,
    expires_with_duration: v.expires_with_duration,
    is_featured: v.is_featured,
    max_quantity_per_order: Number(v.max_quantity_per_order) || 1,
    features: v.features
      .filter((f) => f.label.trim() !== '')
      .map((f) => ({ label: f.label.trim(), feature_key: f.feature_key, is_highlight: f.is_highlight })),
  }
}
