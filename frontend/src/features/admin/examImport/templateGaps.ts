/**
 * Completion templates (fill-blank, drag-drop / word-bank) carry `[[n]]` gap markers (n = question position in the
 * group). In the editor each marker is shown as a non-editable blue chip so it cannot be half-edited, and it is
 * turned back into `[[n]]` before the template is sent.
 */

const MARKER = /\[\[(\d+)\]\]/g
const CHIP = /<span\b[^>]*\bdata-gap="(\d+)"[^>]*>[\s\S]*?<\/span>/g

export const gapsToEditor = (template: string): string =>
  template.replace(MARKER, (_m, n: string) => `<span class="ei-gap mceNonEditable" data-gap="${n}">[ ${n} ]</span>`)

export const editorToTemplate = (html: string): string => html.replace(CHIP, (_m, n: string) => `[[${n}]]`)

/** Gap numbers still present in an editor value (chips) or a raw template (`[[n]]`). */
export function gapsIn(html: string): Set<number> {
  const found = new Set<number>()
  for (const m of editorToTemplate(html).matchAll(MARKER)) found.add(Number(m[1]))
  return found
}
