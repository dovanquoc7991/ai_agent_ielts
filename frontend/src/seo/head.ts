/**
 * Imperative <head> manager used by Seo. React 19 hoisting was not used: it cannot adopt the
 * static tags in index.html (it would create duplicates) and cannot remove them on navigation.
 * Elements created here carry data-seo and are removed by their owner on cleanup. Elements that
 * already exist in index.html are updated in place and fall back to their original value.
 */
const owners = new WeakMap<Element, symbol>()

function find(selector: string): HTMLElement | null {
  return document.head.querySelector<HTMLElement>(selector)
}

export function setMeta(attr: 'name' | 'property', key: string, content: string | undefined, owner: symbol) {
  const el = find(`meta[${attr}="${key}"]`) as HTMLMetaElement | null
  if (content === undefined) {
    if (!el) return
    if (el.dataset.seo) el.remove()
    else if (el.dataset.seoDefault !== undefined) el.content = el.dataset.seoDefault
    return
  }
  if (el) {
    if (!el.dataset.seo && el.dataset.seoDefault === undefined) el.dataset.seoDefault = el.content
    el.content = content
    owners.set(el, owner)
    return
  }
  const created = document.createElement('meta')
  created.setAttribute(attr, key)
  created.content = content
  created.dataset.seo = '1'
  owners.set(created, owner)
  document.head.appendChild(created)
}

export function setCanonical(href: string | undefined, owner: symbol) {
  const el = find('link[rel="canonical"]') as HTMLLinkElement | null
  if (href === undefined) {
    if (el?.dataset.seo) el.remove()
    return
  }
  if (el) {
    el.href = href
    owners.set(el, owner)
    return
  }
  const created = document.createElement('link')
  created.rel = 'canonical'
  created.href = href
  created.dataset.seo = '1'
  owners.set(created, owner)
  document.head.appendChild(created)
}

/** Removes the tags this owner created and still owns (a newer page may have taken them over). */
export function release(owner: symbol) {
  document.head.querySelectorAll('[data-seo]').forEach((el) => {
    if (owners.get(el) === owner) el.remove()
  })
}
