export type MeaningResult = 'correct' | 'close' | 'wrong'

/** Lower case, NFC, punctuation turned into spaces, spaces collapsed. */
function normalize(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,;:!?"'“”‘’()[\]{}\-–—/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Also drops accents, so "chuong trinh hoc" matches "chương trình học" (many keyboards type without marks). */
function fold(text: string): string {
  return normalize(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim()
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

const similarity = (a: string, b: string) => 1 - distance(a, b) / Math.max(a.length, b.length, 1)

/** A meaning line is often several alternatives: "giảm nhẹ, làm dịu / làm giảm". Each part is accepted on its own. */
function alternatives(meanings: string[]): string[] {
  const out = new Set<string>()
  for (const meaning of meanings) {
    const whole = fold(meaning)
    if (whole) out.add(whole)
    for (const part of meaning.split(/[,;/]|\bhoặc\b|\bor\b/i)) {
      const f = fold(part)
      if (f) out.add(f)
    }
  }
  return [...out]
}

/**
 * Checks a typed meaning against the accepted meanings of a word.
 * - correct: same text ignoring case, punctuation and accents, or a small typo (80% similar or better).
 * - close: most of the words of an accepted meaning are there (a near meaning); counts as right, the full answer is shown.
 * - wrong: anything else.
 */
export function matchMeaning(input: string, meanings: string[]): MeaningResult {
  const typed = fold(input)
  if (!typed) return 'wrong'
  const accepted = alternatives(meanings)
  if (accepted.some((a) => a === typed)) return 'correct'
  if (accepted.some((a) => a.length >= 4 && typed.length >= 4 && similarity(a, typed) >= 0.8)) return 'correct'

  const typedTokens = new Set(typed.split(' ').filter((w) => w.length > 1))
  for (const a of accepted) {
    const tokens = a.split(' ').filter((w) => w.length > 1)
    if (tokens.length < 2 || typedTokens.size === 0) continue
    const hits = tokens.filter((w) => typedTokens.has(w)).length
    if (hits / tokens.length >= 0.6 && typedTokens.size <= tokens.length * 2) return 'close'
  }
  return 'wrong'
}
