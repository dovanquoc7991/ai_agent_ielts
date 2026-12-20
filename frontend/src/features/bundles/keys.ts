/** Query keys of the student bundle pages (admin keys live under ['admin', ...]). */
export const bundleKeys = {
  all: ['bundles'] as const,
  list: ['bundles', 'list'] as const,
  detail: (slug: string) => ['bundles', 'detail', slug] as const,
  mine: ['bundles', 'mine'] as const,
}
