export function resultCountText(opts: {
  total: number
  filtered: boolean
  q: string
  updating: boolean
}): string {
  if (opts.updating) return 'Updating results...'
  const { total } = opts
  if (opts.q && !opts.filtered) return `${total} ${total === 1 ? 'result' : 'results'} for "${opts.q}"`
  const noun = total === 1 ? 'package' : 'packages'
  if (opts.filtered || opts.q) return `${total} ${noun} match${total === 1 ? 'es' : ''} your filters`
  return `${total} ${noun}`
}

/** Page numbers to show: first, last, current +-1; gaps are `null` (ellipsis). */
export function pageWindow(page: number, pageCount: number): Array<number | null> {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount))
  const sorted = [...wanted].sort((a, b) => a - b)
  const out: Array<number | null> = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null)
    out.push(n)
  })
  return out
}

