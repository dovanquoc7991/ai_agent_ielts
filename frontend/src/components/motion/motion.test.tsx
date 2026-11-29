import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetViewport, setViewport } from '../../test/helpers'
import { Counter } from './Counter'
import { PageTransition } from './PageTransition'
import { Reveal } from './Reveal'

type IOCallback = (entries: Array<Partial<IntersectionObserverEntry>>) => void
let observers: Array<{ cb: IOCallback; targets: Set<Element> }> = []

class FakeIO {
  cb: IOCallback
  targets = new Set<Element>()
  constructor(cb: IOCallback) {
    this.cb = cb
    observers.push(this)
  }
  observe(el: Element) {
    this.targets.add(el)
  }
  unobserve(el: Element) {
    this.targets.delete(el)
  }
  disconnect() {
    this.targets.clear()
  }
}

const intersectAll = () =>
  act(() => {
    for (const o of observers) o.cb([...o.targets].map((target) => ({ target, isIntersecting: true })))
  })

beforeEach(() => {
  observers = []
  document.documentElement.classList.remove('js-reveal')
  vi.stubGlobal('IntersectionObserver', FakeIO)
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetViewport()
})

describe('Reveal', () => {
  it('is visible by default, opts in via html.js-reveal and shows once intersected', () => {
    render(<Reveal index={2}>Content</Reveal>)
    const el = screen.getByText('Content')
    expect(el).toHaveClass('reveal')
    expect(el).not.toHaveClass('is-in')
    expect(document.documentElement).toHaveClass('js-reveal')
    expect(el.style.getPropertyValue('--reveal-delay')).toBe('120ms')
    intersectAll()
    expect(el).toHaveClass('is-in')
  })

  it('caps the stagger at 300ms', () => {
    render(<Reveal index={40}>Late</Reveal>)
    expect(screen.getByText('Late').style.getPropertyValue('--reveal-delay')).toBe('300ms')
  })

  it('under prefers-reduced-motion: no reveal class and html.js-reveal is never added', () => {
    setViewport(1280, true)
    render(<Reveal>Always visible</Reveal>)
    const el = screen.getByText('Always visible')
    expect(el).not.toHaveClass('reveal')
    expect(document.documentElement).not.toHaveClass('js-reveal')
  })

  it('without IntersectionObserver nothing is ever hidden', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    render(<Reveal>No IO</Reveal>)
    expect(document.documentElement).not.toHaveClass('js-reveal')
  })
})

describe('Counter', () => {
  it('always has the final formatted value in the DOM for assistive tech', () => {
    render(<Counter value={1234} />)
    expect(screen.getByText('1,234', { selector: '.visually-hidden' })).toBeInTheDocument()
    expect(document.querySelector('.counter [aria-hidden="true"]')).toBeInTheDocument()
  })

  it('under reduced motion shows the final value immediately without tweening', () => {
    setViewport(1280, true)
    render(<Counter value={42} />)
    expect(document.querySelector('.counter [aria-hidden="true"]')).toHaveTextContent('42')
    intersectAll()
    expect(document.querySelector('.counter [aria-hidden="true"]')).toHaveTextContent('42')
    expect(observers.every((o) => o.targets.size === 0)).toBe(true) // no observer was ever attached
  })

  it('tweens from 0 to the final value once visible', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    render(<Counter value={80} duration={900} />)
    intersectAll()
    await act(async () => {
      vi.advanceTimersByTime(1000)
    })
    expect(document.querySelector('.counter [aria-hidden="true"]')).toHaveTextContent('80')
    vi.useRealTimers()
  })
})

describe('Counter under reduced motion (F14)', () => {
  it('shows the new value after the value prop changes', () => {
    setViewport(1280, true)
    const { rerender } = render(<Counter value={42} />)
    const visible = () => document.querySelector('.counter [aria-hidden="true"]')
    expect(visible()).toHaveTextContent('42')
    rerender(<Counter value={1234} />)
    expect(visible()).toHaveTextContent('1,234')
    expect(screen.getByText('1,234', { selector: '.visually-hidden' })).toBeInTheDocument()
  })
})

describe('PageTransition', () => {
  it('renders children inside the transition wrapper', () => {
    render(<PageTransition>Page</PageTransition>)
    expect(screen.getByText('Page')).toHaveClass('page-enter')
  })
})
