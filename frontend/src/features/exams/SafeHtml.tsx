import { createElement, Fragment, useMemo, type ReactNode } from 'react'

/**
 * The tags the API keeps in a passage body or a completion template (API_CONTRACT "Passages", "Completion template
 * markup"). Attributes are never rendered, except the whole-number `colspan`/`rowspan` of a table cell.
 */
const ALLOWED = new Set([
  'p', 'br', 'strong', 'em', 'b', 'i', 'u', 'sup', 'sub', 'ul', 'ol', 'li', 'h3', 'h4', 'blockquote',
  'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
])
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'embed'])
/** Parents that cannot hold text: the whitespace the author typed between their children is not content. */
const STRUCTURE = new Set(['table', 'thead', 'tbody', 'tr'])
const MARKER = /(\[\[\d+\]\])/

/** Renders the text of a node; with `gap`, each `[[n]]` becomes `gap(n)`. */
function withGaps(text: string, gap?: (n: number) => ReactNode): ReactNode {
  if (!gap) return text
  return text.split(MARKER).map((part, i) => {
    const m = /^\[\[(\d+)\]\]$/.exec(part)
    return m ? <Fragment key={i}>{gap(Number(m[1]))}</Fragment> : part
  })
}

const span = (el: Element, name: 'colspan' | 'rowspan') => {
  const n = Number(el.getAttribute(name))
  return Number.isInteger(n) && n > 1 && n <= 99 ? n : undefined
}

function toNodes(node: Node, key: number, gap?: (n: number) => ReactNode): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? ''
    if (text.trim() === '' && STRUCTURE.has(node.parentElement?.tagName.toLowerCase() ?? '')) return null
    return <Fragment key={key}>{withGaps(text, gap)}</Fragment>
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null
  const el = node as Element
  const tag = el.tagName.toLowerCase()
  if (DROPPED.has(tag)) return null
  const children = Array.from(el.childNodes).map((c, i) => toNodes(c, i, gap))
  if (tag === 'br') return <br key={key} />
  if (!ALLOWED.has(tag)) return <Fragment key={key}>{children}</Fragment>
  const props: Record<string, unknown> = { key }
  if (tag === 'th' || tag === 'td') {
    props.colSpan = span(el, 'colspan')
    props.rowSpan = span(el, 'rowspan')
  }
  return createElement(tag, props, ...children)
}

/**
 * Renders passage or template markup through a tag whitelist built into React elements (no innerHTML, no attributes,
 * so nothing from the content can run). The server already reduces the body to the same set. `gap` replaces the
 * `[[n]]` markers of a completion template.
 */
export function SafeHtml({ html, className, gap }: { html: string; className?: string; gap?: (n: number) => ReactNode }) {
  const nodes = useMemo(() => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return Array.from(doc.body.childNodes).map((n, i) => toNodes(n, i, gap))
  }, [html, gap])
  return <div className={className ? `ex-prose ${className}` : 'ex-prose'}>{nodes}</div>
}

const gapBox = (n: number) => <span className="ex-gap">{n}</span>

/**
 * A completion template as the author sees it: the markup through the same whitelist, each `[[n]]` as a read-only
 * dashed numbered box (n = the question's number in the group). A template with markup flows like HTML; a plain one
 * keeps its line breaks.
 */
export function TemplatePreview({ template }: { template: string }) {
  return <SafeHtml html={template} gap={gapBox} className={template.includes('<') ? 'ex-tpl ex-tpl--markup' : 'ex-tpl'} />
}
