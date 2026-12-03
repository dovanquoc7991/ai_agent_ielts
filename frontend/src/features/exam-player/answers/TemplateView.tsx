import { createElement, Fragment, useMemo, type ReactNode } from 'react'
import { useT } from '../../../i18n/i18nContext'
import { plainBlocks, splitTemplate } from './options'

/** Markup a template may carry once the API allows it (notes with headings and lists, tables). Attributes are never rendered, except cell spans. */
const ALLOWED = new Set(['p', 'br', 'strong', 'em', 'b', 'i', 'u', 'sup', 'sub', 'ul', 'ol', 'li', 'h3', 'h4', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tr', 'th', 'td'])
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'embed'])
const MARKUP = /<\/?(?:p|br|ul|ol|li|h3|h4|dl|dt|dd|table|thead|tbody|tr|th|td|strong|em|b|i|u|sup|sub)\b/i

type Gap = (position: number) => ReactNode

/** Text with its `[[n]]` placeholders replaced by the gap of question n (the placeholder text when there is none). */
function withGaps(text: string, gap: Gap): ReactNode {
  return splitTemplate(text).map((part, i) => <Fragment key={i}>{part.gap === null ? part.text : (gap(part.gap) ?? part.text)}</Fragment>)
}

const span = (el: Element, name: 'colspan' | 'rowspan') => {
  const n = Number(el.getAttribute(name))
  return Number.isInteger(n) && n > 1 && n <= 12 ? n : undefined
}

function toNodes(node: Node, key: number, gap: Gap): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return <Fragment key={key}>{withGaps(node.textContent ?? '', gap)}</Fragment>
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
 * The authored template of a completion group, laid out as a document with the gaps inline. A plain-text template
 * becomes paragraphs and bullet lists; one with markup (when the API provides it) keeps its headings, lists and
 * tables. A table sits in a labelled, focusable scroll region so a narrow screen never scrolls the page sideways.
 */
export function TemplateView({ template, gap }: { template: string; gap: Gap }) {
  const { t } = useT()
  const body = useMemo(() => (MARKUP.test(template) ? new DOMParser().parseFromString(template, 'text/html').body : null), [template])

  if (body === null) {
    return (
      <div className="xp-template">
        {plainBlocks(template).map((block, i) =>
          block.kind === 'p' ? (
            <p key={i}>{withGaps(block.text, gap)}</p>
          ) : (
            <ul key={i}>
              {block.items.map((item, j) => (
                <li key={j}>{withGaps(item, gap)}</li>
              ))}
            </ul>
          ),
        )}
      </div>
    )
  }
  const hasTable = body.querySelector('table') !== null
  return (
    <div
      className="xp-template xp-template--doc"
      {...(hasTable ? { role: 'region', tabIndex: 0, 'aria-label': t('exam.player.table') } : {})}
    >
      {Array.from(body.childNodes).map((n, i) => toNodes(n, i, gap))}
    </div>
  )
}
