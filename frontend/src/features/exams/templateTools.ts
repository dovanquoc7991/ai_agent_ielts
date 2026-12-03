/** Pure helpers of the completion template editor: snippets to insert and the next gap marker. No DOM. */

export type SnippetKey = 'list' | 'heading' | 'definition' | 'table'

/** Starters for the "Insert" buttons. The words are authored content (English), not interface text. */
export const SNIPPETS: Record<SnippetKey, string> = {
  list: '<ul>\n<li></li>\n<li></li>\n</ul>',
  heading: '<h3>Heading</h3>',
  definition: '<dl>\n<dt>Term</dt>\n<dd></dd>\n</dl>',
  table:
    '<table>\n<thead><tr><th></th><th></th><th></th></tr></thead>\n<tbody>\n' +
    '<tr><td></td><td></td><td></td></tr>\n<tr><td></td><td></td><td></td></tr>\n</tbody>\n</table>',
}

/** The smallest question number (1..count) that has no `[[n]]` marker in the template yet, or null when all are used. */
export function nextMarker(template: string, count: number): number | null {
  const used = new Set(Array.from(template.matchAll(/\[\[(\d+)\]\]/g), (m) => Number(m[1])))
  for (let n = 1; n <= count; n++) if (!used.has(n)) return n
  return null
}

/** Replaces the selection with `text`; `caret` is where the cursor goes (after the inserted text). */
export function insertAt(value: string, start: number, end: number, text: string): { value: string; caret: number } {
  const from = Math.max(0, Math.min(start, value.length))
  const to = Math.max(from, Math.min(end, value.length))
  return { value: value.slice(0, from) + text + value.slice(to), caret: from + text.length }
}
