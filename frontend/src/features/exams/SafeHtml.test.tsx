import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SafeHtml } from './SafeHtml'

/**
 * SafeHtml is the client-side line of defence for passage bodies: even if the server sanitizer is bypassed,
 * only the allowlisted tags are rendered and NO attribute from the content ever reaches the DOM.
 */
const ALLOWED = ['p', 'br', 'strong', 'em', 'b', 'i', 'u', 'sup', 'sub', 'ul', 'ol', 'li', 'h3', 'h4', 'blockquote']

function renderHtml(html: string) {
  const { container } = render(<SafeHtml html={html} />)
  const root = container.firstElementChild as HTMLElement
  // Everything below the wrapper `div` comes from the content.
  const rendered = Array.from(root.querySelectorAll('*'))
  return { root, rendered }
}

function expectSafe(html: string) {
  const { root, rendered } = renderHtml(html)
  for (const el of rendered) {
    expect(ALLOWED, `unexpected <${el.tagName.toLowerCase()}>`).toContain(el.tagName.toLowerCase())
    expect(el.getAttributeNames(), `attributes on <${el.tagName.toLowerCase()}>`).toEqual([])
  }
  expect(root.querySelector('script, style, iframe, object, embed, svg, img, a, link, meta, form, input, math')).toBeNull()
  // Nothing that could run when serialized back either.
  expect(root.innerHTML).not.toMatch(/onerror|onload|onclick|javascript:/i)
  return root
}

describe('SafeHtml', () => {
  it('keeps the allowlisted formatting', () => {
    const root = expectSafe('<h3>Title</h3><p>One <strong>two</strong> <em>three</em><br>four</p><ul><li>a</li></ul><blockquote>q</blockquote>')
    expect(root.querySelector('h3')?.textContent).toBe('Title')
    expect(root.querySelector('strong')?.textContent).toBe('two')
    expect(root.querySelector('br')).not.toBeNull()
    expect(root.querySelectorAll('li')).toHaveLength(1)
  })

  it('does not let an attribute value break out into an injected element', () => {
    const root = expectSafe('<p title="><img src=x onerror=alert(1)>">hi</p>')
    expect(root.querySelector('img')).toBeNull()
    expect(root.querySelector('p')?.textContent).toBe('hi')
  })

  it('handles the unterminated variant of the attribute breakout', () => {
    const root = expectSafe('<p title="><img src=x onerror=alert(1)>">hi')
    expect(root.querySelector('img')).toBeNull()
    expect(root).toHaveTextContent('hi')
  })

  it('treats upper and mixed case tags like lower case ones, and still drops the disallowed', () => {
    const root = expectSafe('<P CLASS="x" ONCLICK="alert(1)">a <STRONG ID="s">b</STRONG></P><SCRIPT>alert(1)</SCRIPT><IMG SRC=x ONERROR=alert(1)><ScRiPt>alert(2)</sCrIpT>')
    expect(root.querySelector('p')).not.toBeNull()
    expect(root.querySelector('strong')?.textContent).toBe('b')
    expect(root).not.toHaveTextContent('alert')
  })

  it('renders nested allowed tags without attributes and unwraps nested disallowed ones', () => {
    const root = expectSafe('<ul><li><strong><em>deep <u onmouseover="x()">er</u></em></strong></li></ul><div><section><p>kept</p></section></div><span style="color:red"><b>bold</b></span>')
    expect(root.querySelector('ul > li > strong > em > u')).not.toBeNull()
    expect(root).toHaveTextContent('deep er')
    expect(root).toHaveTextContent('kept')
    expect(root.querySelector('div, section, span')).toBeNull()
  })

  it('neutralizes <svg onload>', () => {
    const root = expectSafe('<svg onload="alert(1)"><circle r="5" onclick="alert(2)"/></svg><p>after</p>')
    expect(root.querySelector('svg, circle')).toBeNull()
    expect(root).toHaveTextContent('after')
  })

  it('drops <iframe> including srcdoc and src', () => {
    const root = expectSafe('<iframe src="https://evil.test" srcdoc="<script>alert(1)</script>"></iframe><p>after</p>')
    expect(root.querySelector('iframe')).toBeNull()
    expect(root).not.toHaveTextContent('alert')
    expect(root).toHaveTextContent('after')
  })

  it('never renders javascript: links (the anchor is unwrapped to its text)', () => {
    const root = expectSafe('<p><a href="javascript:alert(1)" target="_blank">click</a> <a href=" JaVaScRiPt:alert(2)">me</a></p>')
    expect(root.querySelector('a')).toBeNull()
    expect(root).toHaveTextContent('click me')
  })

  it('drops script and style content entirely, including their text', () => {
    const root = expectSafe('<style>body{display:none}</style><script>alert(document.cookie)</script><p>visible</p><style>p{color:red}</style>')
    expect(root).toHaveTextContent('visible')
    expect(root).not.toHaveTextContent('display')
    expect(root).not.toHaveTextContent('document.cookie')
    expect(root).not.toHaveTextContent('color')
  })

  it('renders no event-handler or other attribute on allowed tags', () => {
    const root = expectSafe(
      '<p onclick="a()" onmouseover="b()" style="x" class="c" id="i" data-x="1" href="javascript:1">p</p>' +
        '<li onfocus="c()" autofocus tabindex="1">li</li><blockquote cite="javascript:1" onclick="d()">q</blockquote>' +
        '<br onload="e()">',
    )
    expect(root.querySelectorAll('p, li, blockquote, br').length).toBe(4)
  })

  it('shows markup-looking text as text, not as elements', () => {
    const { root } = renderHtml('<p>&lt;img src=x onerror=alert(1)&gt;</p>')
    expect(root.querySelector('img')).toBeNull()
    expect(root).toHaveTextContent('<img src=x onerror=alert(1)>')
  })

  it('keeps only its own wrapper attributes (class) and none from the content', () => {
    const { container } = render(<SafeHtml html={'<p onclick="x()">a</p>'} className="extra" />)
    const root = container.firstElementChild as HTMLElement
    expect(root.getAttributeNames()).toEqual(['class'])
    expect(root).toHaveClass('ex-prose', 'extra')
  })
})

describe('SafeHtml template markup', () => {
  const TABLE = '<table><thead><tr><th colspan="2">Item</th></tr></thead>\n<tbody>\n<tr><td rowspan="2">A</td><td>[[1]]</td></tr><tr><td>[[2]]</td></tr></tbody></table><dl><dt>Term</dt><dd>[[3]]</dd></dl>'

  it('keeps tables and definition lists with only whole-number spans as attributes', () => {
    const { container } = render(<SafeHtml html={TABLE.replace('<td>[[2]]', '<td colspan="x" onclick="y()" style="color:red">[[2]]')} />)
    expect(container.querySelector('table thead tr th')?.getAttribute('colspan')).toBe('2')
    expect(container.querySelector('td')?.getAttribute('rowspan')).toBe('2')
    expect(container.querySelector('dl dt + dd')).not.toBeNull()
    for (const el of Array.from(container.querySelectorAll('td, th'))) {
      expect(el.getAttributeNames().filter((n) => !['colspan', 'rowspan'].includes(n))).toEqual([])
    }
    expect(container.innerHTML).not.toMatch(/onclick|style=|colspan="x"/)
  })

  it('shows markers as the gap content and keeps whitespace between table parts out of the DOM', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { container } = render(<SafeHtml html={TABLE} gap={(n) => <b className="g">{n}</b>} />)
    expect(Array.from(container.querySelectorAll('.g')).map((g) => g.textContent)).toEqual(['1', '2', '3'])
    // React warns about whitespace text directly inside table, thead, tbody or tr.
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  it('leaves a marker alone when no gap renderer is given', () => {
    const { container } = render(<SafeHtml html="<p>See [[1]]</p>" />)
    expect(container.textContent).toBe('See [[1]]')
  })
})
