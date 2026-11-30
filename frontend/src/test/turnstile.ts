import { act } from '@testing-library/react'
import { vi } from 'vitest'
import type { TurnstileApi } from '../components/ui/Turnstile'

type RenderOptions = Parameters<TurnstileApi['render']>[1]

/**
 * Stubs the site key and a fake `window.turnstile` (already "loaded", so no script is injected).
 * `solve` delivers a token to the last rendered widget. Call `restore` in afterEach.
 */
export function fakeTurnstile(siteKey = 'test-site-key') {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', siteKey)
  const widgets: RenderOptions[] = []
  const api = {
    render: vi.fn((_el: HTMLElement, options: RenderOptions) => {
      widgets.push(options)
      return `w${widgets.length}`
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  } satisfies TurnstileApi
  window.turnstile = api
  const last = () => {
    const w = widgets.at(-1)
    if (!w) throw new Error('no Turnstile widget rendered')
    return w
  }
  return {
    api,
    widgets,
    solve: (token = 'tok-1') => act(() => last().callback(token)),
    expire: () => act(() => last()['expired-callback']()),
    fail: () => act(() => last()['error-callback']()),
    restore: () => {
      vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
      delete window.turnstile
    },
  }
}
