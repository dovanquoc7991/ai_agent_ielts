/** Writing word count: the number of whitespace-separated tokens. The same rule as the server's `App\Support\WordCount`. */
export function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed === '' ? 0 : trimmed.split(/\s+/u).length
}
