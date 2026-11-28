import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider, ThemeToggle, useTheme } from './index'
import { useReducedMotion } from './useReducedMotion'

type Listener = () => void
const listeners = new Map<string, Set<Listener>>()
let darkSystem = false
let reducedMotion = false

function installMatchMedia() {
  window.matchMedia = vi.fn((query: string) => {
    const set = listeners.get(query) ?? new Set<Listener>()
    listeners.set(query, set)
    return {
      get matches() {
        if (query.includes('prefers-color-scheme: dark')) return darkSystem
        if (query.includes('prefers-reduced-motion')) return reducedMotion
        return false
      },
      media: query,
      addEventListener: (_: string, l: Listener) => set.add(l),
      removeEventListener: (_: string, l: Listener) => set.delete(l),
    }
  }) as unknown as typeof window.matchMedia
}

function Probe() {
  const { mode, resolved, setMode, cycle } = useTheme()
  return (
    <div>
      <span data-testid="state">{`${mode}/${resolved}`}</span>
      <button onClick={() => setMode('dark')}>dark</button>
      <button onClick={() => setMode('light')}>light</button>
      <button onClick={cycle}>cycle</button>
    </div>
  )
}

const root = document.documentElement

beforeEach(() => {
  listeners.clear()
  darkSystem = false
  reducedMotion = false
  installMatchMedia()
  localStorage.clear()
  root.removeAttribute('data-theme')
  root.removeAttribute('data-theme-mode')
  root.className = ''
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ThemeProvider', () => {
  it('defaults to system, follows the OS and does not write storage on first visit', () => {
    darkSystem = true
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('state')).toHaveTextContent('system/dark')
    expect(localStorage.getItem('theme')).toBeNull()
  })

  it('initial state comes from the attributes set by the inline script', () => {
    root.setAttribute('data-theme', 'dark')
    root.setAttribute('data-theme-mode', 'dark')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByTestId('state')).toHaveTextContent('dark/dark')
  })

  it('setMode updates attributes, color-scheme, persists, and removes the transition class after 250ms', async () => {
    vi.useFakeTimers()
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    act(() => screen.getByText('dark').click())
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.getAttribute('data-theme-mode')).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(root.classList.contains('theme-transition')).toBe(true)
    act(() => {
      vi.advanceTimersByTime(260)
    })
    expect(root.classList.contains('theme-transition')).toBe(false)
  })

  it('skips the transition class with reduced motion', () => {
    reducedMotion = true
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    act(() => screen.getByText('dark').click())
    expect(root.classList.contains('theme-transition')).toBe(false)
    expect(root.getAttribute('data-theme')).toBe('dark')
  })

  it('does not crash when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    act(() => screen.getByText('dark').click())
    expect(screen.getByTestId('state')).toHaveTextContent('dark/dark')
  })

  it('re-resolves on OS change while in system mode only', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    darkSystem = true
    act(() => listeners.get('(prefers-color-scheme: dark)')?.forEach((l) => l()))
    expect(screen.getByTestId('state')).toHaveTextContent('system/dark')
    expect(root.getAttribute('data-theme')).toBe('dark')
    act(() => screen.getByText('light').click())
    expect(listeners.get('(prefers-color-scheme: dark)')?.size).toBe(0)
  })

  it('syncs from the storage event of another tab', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: 'dark' }))
    })
    expect(screen.getByTestId('state')).toHaveTextContent('dark/dark')
  })

  it('cycle goes light, dark, system', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    act(() => screen.getByText('light').click())
    act(() => screen.getByText('cycle').click())
    expect(screen.getByTestId('state')).toHaveTextContent('dark/dark')
    act(() => screen.getByText('cycle').click())
    expect(screen.getByTestId('state')).toHaveTextContent('system/light')
  })
})

describe('ThemeToggle', () => {
  it('segmented control exposes radios and arrow keys change the mode', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    )
    expect(screen.getByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked()
    screen.getByRole('radio', { name: 'System' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(root.getAttribute('data-theme')).toBe('dark')
  })

  it('cycle variant announces the next mode in its label', async () => {
    const user = userEvent.setup()
    render(
      <ThemeProvider>
        <ThemeToggle variant="cycle" />
      </ThemeProvider>,
    )
    const btn = screen.getByRole('button', { name: 'Theme: System. Switch to Light.' })
    await user.click(btn)
    expect(screen.getByRole('button', { name: 'Theme: Light. Switch to Dark.' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Theme set to light')
  })

  it('useTheme outside the provider throws a clear error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Probe />)).toThrow(/ThemeProvider/)
  })
})

describe('useReducedMotion shared subscription (F15)', () => {
  function MotionProbe({ id }: { id: number }) {
    const reduced = useReducedMotion()
    return <span data-testid={`m${id}`}>{reduced ? 'reduced' : 'motion'}</span>
  }

  it('creates one MutationObserver for many hook instances and still reacts to the class toggle', async () => {
    const Native = window.MutationObserver
    let constructed = 0
    class CountingObserver extends Native {
      constructor(cb: MutationCallback) {
        super(cb)
        constructed += 1
      }
    }
    vi.stubGlobal('MutationObserver', CountingObserver)
    try {
      const ids = [1, 2, 3, 4, 5, 6]
      const { unmount } = render(
        <>
          {ids.map((id) => (
            <MotionProbe key={id} id={id} />
          ))}
        </>,
      )
      expect(constructed).toBe(1)
      ids.forEach((id) => expect(screen.getByTestId(`m${id}`)).toHaveTextContent('motion'))

      await act(async () => {
        root.classList.add('force-reduced-motion')
      })
      ids.forEach((id) => expect(screen.getByTestId(`m${id}`)).toHaveTextContent('reduced'))

      await act(async () => {
        root.classList.remove('force-reduced-motion')
      })
      ids.forEach((id) => expect(screen.getByTestId(`m${id}`)).toHaveTextContent('motion'))
      expect(constructed).toBe(1)
      unmount()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reacts to the override class on a descendant of <body>', async () => {
    render(<MotionProbe id={9} />)
    const host = document.createElement('div')
    document.body.appendChild(host)
    try {
      await act(async () => {
        host.classList.add('force-reduced-motion')
      })
      expect(screen.getByTestId('m9')).toHaveTextContent('reduced')
    } finally {
      host.remove()
    }
  })
})
