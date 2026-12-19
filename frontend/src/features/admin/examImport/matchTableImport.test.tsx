import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DraftPart } from '../../../api'
import { I18nProvider } from '../../../i18n/I18nProvider'
import { parseReadingDocx } from './docxParser'
import { groupView } from './draftView'
import { PartPreview } from './PartPreview'

const load = (name: string): ArrayBuffer => {
  const b = readFileSync(join(process.cwd(), 'src/features/admin/examImport/fixtures', name))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

/**
 * The server's text conversion of a legend (ExamImportService::plain + buildMatchTable), mirrored here: end of
 * paragraph/row -> newline, end of cell -> space; a line "A. text" is an option, the first other line is the heading.
 */
function serverLegend(html: string) {
  const s = html
    .replace(/<\s*(br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/\s*\r?\n\s*/g, '\n')
    .trim()
  const legend = new Map<string, string>()
  let heading: string | null = null
  for (const line of s.split('\n')) {
    const m = line.trim().match(/^([A-Za-z])\s*[.)]?\s+(\S.*)$/)
    if (m) legend.set(m[1].toUpperCase(), m[2].trim())
    else if (heading === null && legend.size === 0 && line.trim() !== '') heading = line.trim()
  }
  return { legend, heading }
}

describe('p2 "List of Researchers": parser output -> server conversion -> preview', () => {
  it('keeps the four names and the heading through the whole chain', async () => {
    const p = await parseReadingDocx(load('p2-paper.docx'), load('p2-key.docx'))
    const g = p.groups[1]
    const { legend, heading } = serverLegend(g.imgContent ?? '')
    expect(heading).toBe('List of Researchers')
    expect([...legend.entries()]).toEqual([
      ['A', 'Elizabeth Blackburn'],
      ['B', 'Dr Michael Fossil'],
      ['C', 'Dr Elissa Appel'],
      ['D', 'Dr Christian Werner'],
    ])

    const draftGroup = {
      index: 1,
      source_type: 'MATCH_TABLE',
      skipped: false,
      detected_type: 'MATCHING_FEATURES',
      question_type: 'MATCHING_FEATURES',
      alternatives: [],
      title: 'Questions 21-23',
      instruction: 'Choose the correct researcher, A-D, for each statement.',
      payload: {
        options: (g.choices ?? []).map((label) => ({ label, text: legend.get(label) ?? `Option ${label}` })),
        options_reusable: true,
        display: 'TABLE',
        options_heading: heading,
      },
      questions: g.questions.map((q) => ({ payload: { prompt: q.question }, answers: [{ value: String(q.answer) }] })),
      reference_numbers: { first: 21, last: 23 },
    } as unknown as DraftPart['groups'][number]
    const part = {
      index: 0,
      importable: true,
      part_number: 2,
      passage: { title: 'Buying Time', body: '', transcript: null, audio_asset_id: null },
      groups: [draftGroup],
      source: 'p2',
      duplicate: null,
      issues: [],
    } as DraftPart

    expect(groupView(draftGroup, 21, {}, '0.1').sharedHeading).toBe('List of Researchers')
    render(
      <I18nProvider>
        <PartPreview part={part} passage="" templates={{}} answers={{}} />
      </I18nProvider>,
    )
    const list = screen.getByRole('table', { name: 'List of Researchers' })
    for (const name of ['Elizabeth Blackburn', 'Dr Michael Fossil', 'Dr Elissa Appel', 'Dr Christian Werner']) {
      expect(within(list).getByText(name)).toBeInTheDocument()
    }
    expect(screen.queryByText(/^Option [A-D]$/)).toBeNull()
    expect(screen.getAllByRole('radio')).toHaveLength(12)
  })
})
