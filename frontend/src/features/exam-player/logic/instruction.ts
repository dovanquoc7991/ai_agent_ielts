/**
 * Word-limit phrases in an instruction ("ONE WORD AND/OR A NUMBER") are written in capitals by the authors. This finds
 * runs of two or more capitalised words so the player can show them in bold. Plain text in, segments out: no markup
 * is ever taken from the content.
 */
const WORD = String.raw`(?:[A-Z]+(?:[/'-][A-Z]+)*|\d+)`
const LIMIT = new RegExp(String.raw`(?<![A-Za-z0-9])[A-Z]{2,}(?:[/'-][A-Z]+)*(?:\s+${WORD})+(?![A-Za-z0-9])`, 'g')

export interface Segment {
  text: string
  strong: boolean
}

export function emphasiseLimits(text: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  for (const m of text.matchAll(LIMIT)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), strong: false })
    out.push({ text: m[0], strong: true })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last), strong: false })
  return out
}
