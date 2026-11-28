import type { ApiPackage } from '../../api'
import { formatDuration } from '../../components/ui/packageFormat'

export const PURCHASE_NOTE_ID = 'purchase-note'

export function savingsAmount(pkg: Pick<ApiPackage, 'price' | 'original_price'>): number | null {
  const orig = pkg.original_price
  if (!orig || orig.currency !== pkg.price.currency || orig.amount <= pkg.price.amount) return null
  return orig.amount - pkg.price.amount
}

export function validityLines(pkg: ApiPackage): string[] {
  const lines: string[] = []
  if (pkg.validity) {
    lines.push(
      `Access runs for ${formatDuration(pkg.validity.value, pkg.validity.unit)}, counted from the date your package is activated.`,
    )
  } else if (!pkg.unlimited_tests) {
    lines.push('This package has no expiry date. Tests stay available until you use them.')
  }
  if (pkg.tests_total != null && pkg.validity && pkg.expires_with_duration) {
    lines.push('Access ends when all tests are used or the validity period ends, whichever comes first.')
  }
  // expires_with_duration=false on tests + duration: wording pending business confirmation, show nothing.
  if (pkg.unlimited_tests && pkg.validity) {
    lines.push('Unlimited tests during the validity period.')
  }
  return lines
}

