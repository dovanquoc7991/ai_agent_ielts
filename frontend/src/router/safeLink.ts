/**
 * An in-app path from server data (notification or schedule `link`), or null. Only a path that starts with a single
 * "/" is accepted: no "//host" or "/\\host" (protocol-relative), no "scheme:" URL, no whitespace or control characters.
 */
export function safeLink(link: string | null | undefined): string | null {
  if (typeof link !== 'string' || link === '') return null
  if (!link.startsWith('/') || link.startsWith('//') || link.startsWith('/\\')) return null
  // eslint-disable-next-line no-control-regex
  if (/[\s\x00-\x1f\x7f]/.test(link)) return null
  return link
}
