import { list, rec, str } from '../../exams/json'

export interface Option {
  label: string
  text: string
}
export const optionsOf = (v: unknown): Option[] => list(v).map((o) => ({ label: str(rec(o).label), text: str(rec(o).text) }))
export const optionText = (o: Option) => `${o.label}. ${o.text}`

/** The three fixed answers of True/False/Not Given and Yes/No/Not Given. The label is the value the API stores; the words are exam content (English). */
export const TRI_STATE_OPTIONS: Record<'TRUE_FALSE_NOT_GIVEN' | 'YES_NO_NOT_GIVEN', Option[]> = {
  TRUE_FALSE_NOT_GIVEN: [
    { label: 'TRUE', text: 'True' },
    { label: 'FALSE', text: 'False' },
    { label: 'NOT_GIVEN', text: 'Not Given' },
  ],
  YES_NO_NOT_GIVEN: [
    { label: 'YES', text: 'Yes' },
    { label: 'NO', text: 'No' },
    { label: 'NOT_GIVEN', text: 'Not Given' },
  ],
}

export type TemplateBlock = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] }

const BULLET = /^\s*[-•*]\s+/

/**
 * A plain-text template as blocks: each non-empty line is a paragraph, and consecutive lines that start with "- ",
 * "• " or "* " are one bullet list. The API keeps the template as plain text today, so this is all the structure
 * it can express.
 */
export function plainBlocks(template: string): TemplateBlock[] {
  const blocks: TemplateBlock[] = []
  for (const line of template.split('\n')) {
    if (line.trim() === '') continue
    const bullet = BULLET.test(line)
    const last = blocks[blocks.length - 1]
    if (bullet && last?.kind === 'ul') last.items.push(line.replace(BULLET, ''))
    else if (bullet) blocks.push({ kind: 'ul', items: [line.replace(BULLET, '')] })
    else blocks.push({ kind: 'p', text: line })
  }
  return blocks
}

/** Template placeholders `[[n]]`; n is the question's position in the group. */
const PLACEHOLDER = /\[\[(\d+)\]\]/g

export function splitTemplate(template: string): { text: string; gap: number | null }[] {
  const parts: { text: string; gap: number | null }[] = []
  let last = 0
  for (const m of template.matchAll(PLACEHOLDER)) {
    if (m.index > last) parts.push({ text: template.slice(last, m.index), gap: null })
    parts.push({ text: m[0], gap: Number(m[1]) })
    last = m.index + m[0].length
  }
  if (last < template.length) parts.push({ text: template.slice(last), gap: null })
  return parts
}
