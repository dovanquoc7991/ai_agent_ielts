import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { ExamTimer } from './ExamTimer'

const T0 = Date.parse('2026-12-03T10:00:00Z')

function mount(deadline: string, onTimeUp = vi.fn(), announce = vi.fn()) {
  render(
    <I18nProvider>
      <ExamTimer deadline={deadline} offsetMs={0} onTimeUp={onTimeUp} announce={announce} />
    </I18nProvider>,
  )
  return { onTimeUp, announce }
}

describe('ExamTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(T0)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is not a live region, and announces only milestones (polite, then assertive from one minute)', () => {
    const { announce } = mount(new Date(T0 + 10 * 60_000 + 1000).toISOString())
    expect(screen.getByRole('timer')).toHaveAttribute('aria-live', 'off')
    expect(announce).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(2000)) // 9:59 -> crosses 10 minutes
    expect(announce).toHaveBeenLastCalledWith('polite', '10 minutes remaining')
    act(() => void vi.advanceTimersByTime(5 * 60_000)) // crosses 5 minutes
    expect(announce).toHaveBeenLastCalledWith('polite', '5 minutes remaining')
    act(() => void vi.advanceTimersByTime(4 * 60_000)) // crosses 1 minute
    expect(announce).toHaveBeenLastCalledWith('assertive', '1 minute remaining')
    // Ordinary ticks in between announce nothing: one call each for 10, 5 and 1 minutes.
    expect(announce).toHaveBeenCalledTimes(3)
  })

  it('reads the time on demand from the clock button', () => {
    const { announce } = mount(new Date(T0 + 125_000).toISOString())
    act(() => screen.getByRole('button', { name: /Time remaining/ }).click())
    expect(announce).toHaveBeenCalledWith('polite', expect.stringMatching(/2 minutes/))
  })

  it('fires again after a resync moved the deadline ahead and that new deadline passes', () => {
    const onTimeUp = vi.fn()
    const announce = vi.fn()
    const view = (deadline: string) => (
      <I18nProvider>
        <ExamTimer deadline={deadline} offsetMs={0} onTimeUp={onTimeUp} announce={announce} />
      </I18nProvider>
    )
    const { rerender } = render(view(new Date(T0 + 2000).toISOString()))
    act(() => void vi.advanceTimersByTime(5000))
    expect(onTimeUp).toHaveBeenCalledTimes(1)
    // The server extended the time: the clock runs again and the next zero is reported as well.
    rerender(view(new Date(T0 + 5000 + 3000).toISOString()))
    expect(screen.getByRole('button', { name: /Time remaining/ })).toHaveAccessibleName(/0:03/)
    act(() => void vi.advanceTimersByTime(4000))
    expect(onTimeUp).toHaveBeenCalledTimes(2)
  })

  it('calls onTimeUp once when the server deadline passes', () => {
    const { onTimeUp } = mount(new Date(T0 + 3000).toISOString())
    act(() => void vi.advanceTimersByTime(10_000))
    expect(onTimeUp).toHaveBeenCalledTimes(1)
  })
})
