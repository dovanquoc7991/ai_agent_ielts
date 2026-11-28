/** Major-unit <-> minor-unit conversion for admin money inputs (decision #2: integer minor units). */
export function fractionDigits(currency: string): number {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

/** "49.00" -> 4900. Returns null for anything that is not a plain non-negative decimal within the currency's precision. */
export function toMinor(input: string, currency: string): number | null {
  const t = input.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const digits = fractionDigits(currency)
  const [whole, frac = ''] = t.split('.')
  if (frac.length > digits) return null
  const n = Number(whole + frac.padEnd(digits, '0'))
  return Number.isSafeInteger(n) ? n : null
}

/** 4900 -> "49.00". */
export function fromMinor(amount: number | null | undefined, currency: string): string {
  if (amount === null || amount === undefined) return ''
  const digits = fractionDigits(currency)
  return (amount / 10 ** digits).toFixed(digits)
}

/** Integer percent off, derived from price and original price (never typed by the admin). */
export function discountPercent(price: number | null, original: number | null): number | null {
  if (price === null || original === null || original <= 0 || price >= original) return null
  return Math.round((1 - price / original) * 100)
}
