import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { heartbeatAttempt } from '../../api'
import { HEARTBEAT_MS, useAttemptHeartbeat } from './useAttemptHeartbeat'

vi.mock('../../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api')>()),
  heartbeatAttempt: vi.fn(() => Promise.resolve()),
}))

const beat = vi.mocked(heartbeatAttempt)
let hidden = false

function setHidden(value: boolean) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  beat.mockClear()
  beat.mockImplementation(() => Promise.resolve())
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useAttemptHeartbeat (study time)', () => {
  it('beats every 30 s while the attempt is running and the tab is visible', () => {
    renderHook(() => useAttemptHeartbeat('ATT1', true))
    vi.advanceTimersByTime(HEARTBEAT_MS - 1)
    expect(beat).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(beat).toHaveBeenCalledTimes(1)
    expect(beat).toHaveBeenCalledWith('ATT1')
    vi.advanceTimersByTime(HEARTBEAT_MS)
    expect(beat).toHaveBeenCalledTimes(2)
  })

  it('pauses while the tab is hidden and resumes when it is visible again', () => {
    renderHook(() => useAttemptHeartbeat('ATT1', true))
    vi.advanceTimersByTime(HEARTBEAT_MS)
    expect(beat).toHaveBeenCalledTimes(1)
    setHidden(true)
    vi.advanceTimersByTime(HEARTBEAT_MS * 3)
    expect(beat).toHaveBeenCalledTimes(1)
    setHidden(false)
    vi.advanceTimersByTime(HEARTBEAT_MS)
    expect(beat).toHaveBeenCalledTimes(2)
  })

  it('does not start in a hidden tab', () => {
    hidden = true
    renderHook(() => useAttemptHeartbeat('ATT1', true))
    vi.advanceTimersByTime(HEARTBEAT_MS * 2)
    expect(beat).not.toHaveBeenCalled()
  })

  it('never beats when the attempt is not running, stops when it ends, and stops on unmount', () => {
    const { rerender, unmount } = renderHook(({ active }) => useAttemptHeartbeat('ATT1', active), { initialProps: { active: false } })
    vi.advanceTimersByTime(HEARTBEAT_MS * 2)
    expect(beat).not.toHaveBeenCalled()

    rerender({ active: true })
    vi.advanceTimersByTime(HEARTBEAT_MS)
    expect(beat).toHaveBeenCalledTimes(1)
    rerender({ active: false })
    vi.advanceTimersByTime(HEARTBEAT_MS * 2)
    expect(beat).toHaveBeenCalledTimes(1)

    rerender({ active: true })
    unmount()
    vi.advanceTimersByTime(HEARTBEAT_MS * 2)
    expect(beat).toHaveBeenCalledTimes(1)
    // A visibility change after unmount does not restart it.
    setHidden(false)
    vi.advanceTimersByTime(HEARTBEAT_MS)
    expect(beat).toHaveBeenCalledTimes(1)
  })

  it('ignores failures and keeps beating', async () => {
    beat.mockImplementation(() => Promise.reject(new Error('offline')))
    renderHook(() => useAttemptHeartbeat('ATT1', true))
    vi.advanceTimersByTime(HEARTBEAT_MS)
    await Promise.resolve()
    vi.advanceTimersByTime(HEARTBEAT_MS)
    expect(beat).toHaveBeenCalledTimes(2)
  })
})
