import { StrictMode, createRef, useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nContext } from '../../i18n/i18nContext'
import { createFormatters } from '../../i18n/translate'
import { ThemeContext } from '../../theme/themeContext'
import { TURNSTILE_SCRIPT_SRC, Turnstile, type TurnstileApi, type TurnstileHandle } from './Turnstile'

const scripts = () => document.head.querySelectorAll(`script[src="${TURNSTILE_SCRIPT_SRC}"]`)

function fakeApi() {
  return {
    render: vi.fn<TurnstileApi['render']>(() => 'w1'),
    reset: vi.fn<TurnstileApi['reset']>(),
    remove: vi.fn<TurnstileApi['remove']>(),
  }
}

afterEach(() => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  vi.restoreAllMocks()
  delete window.turnstile
  scripts().forEach((s) => s.remove())
})

/** Width of the widget container, as layout would report it (jsdom has no layout: 0). */
const stubWidth = (width: number) => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)

// The script loader is module state: each test leaves no pending load behind (window.turnstile is the cache).
describe('Turnstile', () => {
  it('injects the script once for several widgets, then renders each explicitly with the site key', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const onToken = vi.fn()
    render(
      <>
        <Turnstile onToken={onToken} id="a" />
        <Turnstile onToken={onToken} id="b" />
      </>,
    )
    expect(scripts()).toHaveLength(1)
    const script = scripts()[0] as HTMLScriptElement
    expect(script.src).toContain('render=explicit')

    const api = fakeApi()
    window.turnstile = api
    act(() => {
      script.dispatchEvent(new Event('load'))
    })
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(2))
    const [el, options] = api.render.mock.calls[0]
    expect(el.id).toBe('a')
    expect(options).toMatchObject({ sitekey: 'site-123', language: 'en', theme: 'auto' })

    act(() => options.callback('tok'))
    expect(onToken).toHaveBeenLastCalledWith('tok')
    act(() => options['expired-callback']())
    expect(onToken).toHaveBeenLastCalledWith(null)
    expect(scripts()).toHaveLength(1)
  })

  it('after a script error, a later mount injects a new script and renders', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const onError = vi.fn()
    const first = render(<Turnstile onToken={() => {}} onError={onError} />)
    const failed = scripts()[0] as HTMLScriptElement
    act(() => {
      failed.dispatchEvent(new Event('error'))
    })
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    expect(failed.isConnected).toBe(false)
    first.unmount()

    render(<Turnstile onToken={() => {}} />)
    expect(scripts()).toHaveLength(1)
    const retry = scripts()[0] as HTMLScriptElement
    expect(retry).not.toBe(failed)
    const api = fakeApi()
    window.turnstile = api
    act(() => {
      retry.dispatchEvent(new Event('load'))
    })
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(1))
  })

  it('a script that loads without window.turnstile reports an error, and a later mount tries again', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const onError = vi.fn()
    const first = render(<Turnstile onToken={() => {}} onError={onError} />)
    const loaded = scripts()[0] as HTMLScriptElement
    act(() => {
      loaded.dispatchEvent(new Event('load'))
    })
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    first.unmount()

    render(<Turnstile onToken={() => {}} />)
    expect(scripts()).toHaveLength(1)
    const retry = scripts()[0] as HTMLScriptElement
    expect(retry).not.toBe(loaded)
    const api = fakeApi()
    window.turnstile = api
    act(() => {
      retry.dispatchEvent(new Event('load'))
    })
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(1))
  })

  it('renders nothing and loads nothing without a site key', () => {
    const before = scripts().length
    const { container } = render(<Turnstile onToken={() => {}} />)
    expect(container).toBeEmptyDOMElement()
    expect(scripts()).toHaveLength(before)
  })

  it('follows the app theme and locale, resets imperatively and removes the widget on unmount', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const api = fakeApi()
    window.turnstile = api
    const onToken = vi.fn()
    const onError = vi.fn()
    const ref = createRef<TurnstileHandle>()
    const { unmount } = render(
      <ThemeContext.Provider value={{ mode: 'dark', resolved: 'dark', setMode: () => {}, cycle: () => {} }}>
        <I18nContext.Provider value={{ locale: 'vi', setLocale: () => {}, ...createFormatters('vi') }}>
          <Turnstile ref={ref} onToken={onToken} onError={onError} />
        </I18nContext.Provider>
      </ThemeContext.Provider>,
    )
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(1))
    const options = api.render.mock.calls[0][1]
    expect(options).toMatchObject({ theme: 'dark', language: 'vi' })

    act(() => options['error-callback']())
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onToken).toHaveBeenLastCalledWith(null)

    act(() => options.callback('tok'))
    act(() => ref.current?.reset())
    expect(api.reset).toHaveBeenCalledWith('w1')
    expect(onToken).toHaveBeenLastCalledWith(null)

    unmount()
    expect(api.remove).toHaveBeenCalledWith('w1')
  })

  it.each([
    [299, 'compact'],
    [0, 'compact'],
    [300, 'flexible'],
    [640, 'flexible'],
  ] as const)('a %ipx container gets the %s size (the flexible widget needs 300px)', async (width, size) => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const api = fakeApi()
    window.turnstile = api
    stubWidth(width)
    render(<Turnstile onToken={() => {}} />)
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(1))
    expect(api.render.mock.calls[0][1].size).toBe(size)
  })

  it('a theme or locale change removes the widget, clears the token and renders it again (size re-measured)', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const api = fakeApi()
    window.turnstile = api
    const onToken = vi.fn()
    const width = stubWidth(640)
    function Harness() {
      const [resolved, setResolved] = useState<'light' | 'dark'>('light')
      const [locale, setLocale] = useState<'en' | 'vi'>('en')
      return (
        <ThemeContext.Provider value={{ mode: resolved, resolved, setMode: () => {}, cycle: () => {} }}>
          <I18nContext.Provider value={{ locale, setLocale: () => {}, ...createFormatters(locale) }}>
            <button onClick={() => setResolved('dark')}>dark</button>
            <button onClick={() => setLocale('vi')}>vi</button>
            <Turnstile onToken={onToken} />
          </I18nContext.Provider>
        </ThemeContext.Provider>
      )
    }
    const user = userEvent.setup()
    render(<Harness />)
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(1))
    expect(api.render.mock.calls[0][1]).toMatchObject({ theme: 'light', language: 'en', size: 'flexible' })
    act(() => api.render.mock.calls[0][1].callback('tok'))
    expect(onToken).toHaveBeenLastCalledWith('tok')

    width.mockReturnValue(280)
    await user.click(screen.getByRole('button', { name: 'dark' }))
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(2))
    expect(api.remove).toHaveBeenCalledWith('w1')
    expect(onToken).toHaveBeenLastCalledWith(null)
    expect(api.render.mock.calls[1][1]).toMatchObject({ theme: 'dark', language: 'en', size: 'compact' })

    await user.click(screen.getByRole('button', { name: 'vi' }))
    await waitFor(() => expect(api.render).toHaveBeenCalledTimes(3))
    expect(api.remove).toHaveBeenCalledTimes(2)
    expect(api.render.mock.calls[2][1]).toMatchObject({ theme: 'dark', language: 'vi' })
  })

  it('renders exactly one live widget under StrictMode (the double mount removes the first)', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-123')
    const api = fakeApi()
    let n = 0
    api.render.mockImplementation(() => `w${++n}`)
    window.turnstile = api
    render(
      <StrictMode>
        <Turnstile onToken={() => {}} />
      </StrictMode>,
    )
    await waitFor(() => expect(api.render).toHaveBeenCalled())
    // window.turnstile is already loaded, so the cancelled first effect never renders
    await new Promise((r) => setTimeout(r, 0))
    expect(api.render).toHaveBeenCalledTimes(1)
    expect(api.remove).not.toHaveBeenCalled()
  })
})
