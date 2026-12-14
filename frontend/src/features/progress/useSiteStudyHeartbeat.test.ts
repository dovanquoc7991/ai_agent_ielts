import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { heartbeatStudyTime } from '../../api/progress'
import { SITE_STUDY_HEARTBEAT_MS, useSiteStudyHeartbeat } from './useSiteStudyHeartbeat'

vi.mock('../../api/progress', () => ({
  heartbeatStudyTime: vi.fn(() => Promise.resolve()),
}))

// test/setup.ts turns the hook off for every other test.
vi.unmock('./useSiteStudyHeartbeat')

const heartbeat = vi.mocked(heartbeatStudyTime)
let hidden = false

const flushHeartbeats = async () => vi.advanceTimersByTimeAsync(0)

function setHidden(value: boolean) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  heartbeat.mockClear()
  heartbeat.mockImplementation(() => Promise.resolve())
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})

afterEach(() => vi.useRealTimers())

describe('useSiteStudyHeartbeat', () => {
  it('starts tracking on-screen site time and sends periodic heartbeats', async () => {
    renderHook(() => useSiteStudyHeartbeat(true))
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenCalledWith(true)

    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS)
    expect(heartbeat).toHaveBeenCalledTimes(2)
    expect(heartbeat).toHaveBeenLastCalledWith(true)
  })

  it('pauses while hidden and resumes on-screen', async () => {
    renderHook(() => useSiteStudyHeartbeat(true))
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenCalledWith(true)
    setHidden(true)
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenLastCalledWith(false)

    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS * 2)
    expect(heartbeat).toHaveBeenCalledTimes(2)
    setHidden(false)
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenLastCalledWith(true)
  })

  it('clears activity when disabled and stops on unmount', async () => {
    const { rerender, unmount } = renderHook(({ active }) => useSiteStudyHeartbeat(active), {
      initialProps: { active: true },
    })
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenCalledWith(true)
    rerender({ active: false })
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenLastCalledWith(false)
    const count = heartbeat.mock.calls.length
    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS * 2)
    expect(heartbeat).toHaveBeenCalledTimes(count)

    rerender({ active: true })
    await flushHeartbeats()
    unmount()
    await flushHeartbeats()
    expect(heartbeat).toHaveBeenLastCalledWith(false)
    const unmountedCount = heartbeat.mock.calls.length
    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS)
    expect(heartbeat).toHaveBeenCalledTimes(unmountedCount)
  })

  it('sends nothing for someone the endpoint refuses, also when the tab is hidden', async () => {
    const { unmount } = renderHook(() => useSiteStudyHeartbeat(false, false))
    setHidden(true)
    setHidden(false)
    unmount()
    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS)
    expect(heartbeat).not.toHaveBeenCalled()
  })

  it('sends no closing heartbeat after signing out', async () => {
    const { rerender } = renderHook(({ signedIn }) => useSiteStudyHeartbeat(signedIn, signedIn), {
      initialProps: { signedIn: true },
    })
    await flushHeartbeats()
    rerender({ signedIn: false })
    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS)
    expect(heartbeat.mock.calls).toEqual([[true]])
  })

  it('reports a failed heartbeat and retries on the next interval', async () => {
    const error = new Error('offline')
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    heartbeat.mockRejectedValueOnce(error)
    renderHook(() => useSiteStudyHeartbeat(true))
    await flushHeartbeats()
    expect(report).toHaveBeenCalledWith('Unable to record website study time', error)

    await vi.advanceTimersByTimeAsync(SITE_STUDY_HEARTBEAT_MS)
    expect(heartbeat).toHaveBeenCalledTimes(2)
    report.mockRestore()
  })
})
