import { act, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../i18n'
import { AfterLoader } from './AfterLoader'
import { loaderTiming, useLoader, useLoaderHold } from './loaderContext'
import { PracticeLoaderProvider } from './PracticeLoaderProvider'

const mounted = vi.fn()

function Game() {
  useEffect(() => mounted(), [])
  return <p>game</p>
}

function Start({ pending }: { pending: boolean }) {
  const { play, hide } = useLoader()
  useLoaderHold(pending)
  return (
    <>
      <button type="button" onClick={play}>start</button>
      <button type="button" onClick={hide}>fail</button>
    </>
  )
}

const tree = (node: React.ReactNode) => (
  <I18nProvider>
    <PracticeLoaderProvider>{node}</PracticeLoaderProvider>
  </I18nProvider>
)
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers()
  loaderTiming.minMs = 3000
  mounted.mockClear()
})
afterEach(() => {
  loaderTiming.minMs = 0
  vi.useRealTimers()
})

describe('practice loading screen', () => {
  it('covers for the minimum time and only then mounts the game', () => {
    render(tree(<AfterLoader><Game /></AfterLoader>))
    expect(screen.getByRole('status')).toBeInTheDocument()
    pass(2999)
    expect(mounted).not.toHaveBeenCalled()
    pass(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText('game')).toBeInTheDocument()
  })

  it('stays up while the data is still loading', () => {
    const { rerender } = render(tree(<AfterLoader pending><Game /></AfterLoader>))
    pass(5000)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(mounted).not.toHaveBeenCalled()
    rerender(tree(<AfterLoader><Game /></AfterLoader>))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText('game')).toBeInTheDocument()
  })

  it('gives up on a request that hangs', () => {
    render(tree(<AfterLoader pending><Game /></AfterLoader>))
    pass(loaderTiming.maxMs)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('closes at once when starting fails', () => {
    render(tree(<Start pending={false} />))
    act(() => screen.getByRole('button', { name: 'start' }).click())
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => screen.getByRole('button', { name: 'fail' }).click())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
