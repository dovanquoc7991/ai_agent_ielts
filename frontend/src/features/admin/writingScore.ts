/** One Writing criterion score: 0 to 9 in steps of 0.5 (the server rule, checked here only to save a round trip). Null when invalid or empty. */
export function parseCriterion(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 9 && Number.isInteger(n * 2) ? n : null
}
