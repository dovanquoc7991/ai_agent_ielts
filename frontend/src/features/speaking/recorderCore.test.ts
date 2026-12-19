import { afterEach, describe, expect, it, vi } from 'vitest'
import { startCountdown } from './countdown'
import { baseMime, isAllowedMime, MIME_PREFERENCE, pickMimeType } from './mime'
import { initialRecorderState, isCapturing, isUnsaved, recorderReducer, type RecorderEvent, type RecorderState } from './recorderMachine'

const run = (state: RecorderState, ...events: RecorderEvent[]) => events.reduce(recorderReducer, state)
const types = (...supported: string[]) => (type: string) => supported.includes(type)

describe('MIME detection', () => {
  it('prefers WebM/Opus, then MP4, then Ogg/Opus', () => {
    expect([...MIME_PREFERENCE]).toEqual(['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'])
    expect(pickMimeType(types('audio/webm;codecs=opus', 'audio/mp4'))).toBe('audio/webm;codecs=opus')
    expect(pickMimeType(types('audio/mp4', 'audio/ogg;codecs=opus'))).toBe('audio/mp4')
    expect(pickMimeType(types('audio/ogg;codecs=opus'))).toBe('audio/ogg;codecs=opus')
  })

  it('returns null when nothing matches, when the check is missing or when it throws', () => {
    expect(pickMimeType(types('video/webm'))).toBeNull()
    expect(pickMimeType(undefined)).toBeNull()
    expect(
      pickMimeType((type) => {
        if (type === 'audio/webm;codecs=opus') throw new Error('boom')
        return type === 'audio/mp4'
      }),
    ).toBe('audio/mp4')
  })

  it('accepts only the containers the server accepts', () => {
    for (const ok of ['audio/webm', 'audio/webm;codecs=opus', 'audio/ogg; codecs=opus', 'audio/mp4', 'AUDIO/MP4']) expect(isAllowedMime(ok)).toBe(true)
    for (const bad of ['', 'audio/mpeg', 'video/webm', 'audio/wav', 'audio/webmx']) expect(isAllowedMime(bad)).toBe(false)
    expect(baseMime('Audio/WebM;codecs=opus')).toBe('audio/webm')
  })
})

describe('recorder state machine', () => {
  it('walks the happy path: microphone check, take, upload, saved', () => {
    let mic = initialRecorderState()
    mic = run(mic, { type: 'REQUEST' })
    expect(mic.phase).toBe('requesting')
    mic = run(mic, { type: 'GRANTED' })
    expect(mic.phase).toBe('ready')

    let take = initialRecorderState(false, 'ready')
    take = run(take, { type: 'START' })
    expect(take.phase).toBe('recording')
    expect(isCapturing(take.phase)).toBe(true)
    take = run(take, { type: 'STOP' })
    expect(take).toMatchObject({ phase: 'stopping', stopReason: 'user' })
    take = run(take, { type: 'STOPPED', hasAudio: true })
    expect(take.phase).toBe('uploading')
    expect(isUnsaved(take.phase)).toBe(true)
    take = run(take, { type: 'UPLOADED' })
    expect(take.phase).toBe('uploaded')
    expect(isUnsaved(take.phase)).toBe(false)
  })

  it('maps a refused microphone to denied, no_device, unsupported and insecure, and lets the student try again', () => {
    expect(run(initialRecorderState(), { type: 'REQUEST' }, { type: 'DENIED' }).phase).toBe('denied')
    expect(run(initialRecorderState(), { type: 'REQUEST' }, { type: 'NO_DEVICE' }).phase).toBe('no_device')
    expect(run(initialRecorderState(), { type: 'UNSUPPORTED' }).phase).toBe('unsupported')
    expect(run(initialRecorderState(), { type: 'INSECURE' }).phase).toBe('insecure')
    expect(run(initialRecorderState(), { type: 'REQUEST' }, { type: 'DENIED' }, { type: 'REQUEST' }).phase).toBe('requesting')
    expect(run(initialRecorderState(), { type: 'REQUEST' }, { type: 'NO_DEVICE' }, { type: 'REQUEST' }).phase).toBe('requesting')
    // An unsupported browser has no way forward.
    expect(run(initialRecorderState(), { type: 'UNSUPPORTED' }, { type: 'REQUEST' }).phase).toBe('unsupported')
  })

  it('refuses a microphone that stops working after the check', () => {
    expect(run(initialRecorderState(false, 'ready'), { type: 'DENIED' }).phase).toBe('denied')
    expect(run(initialRecorderState(false, 'ready'), { type: 'NO_DEVICE' }).phase).toBe('no_device')
  })

  it('pauses only when the mode allows it', () => {
    const fixed = run(initialRecorderState(false, 'ready'), { type: 'START' }, { type: 'PAUSE' })
    expect(fixed.phase).toBe('recording')
    const pausable = run(initialRecorderState(true, 'ready'), { type: 'START' }, { type: 'PAUSE' })
    expect(pausable.phase).toBe('paused')
    expect(run(pausable, { type: 'RESUME' }).phase).toBe('recording')
    expect(run(pausable, { type: 'STOP' }).phase).toBe('stopping')
  })

  it('goes straight to uploading with the reason when the recorder ends by itself, and back to ready when nothing was captured', () => {
    const lost = run(initialRecorderState(false, 'ready'), { type: 'START' }, { type: 'STOP', reason: 'device_lost' }, { type: 'STOPPED', hasAudio: true })
    expect(lost).toMatchObject({ phase: 'uploading', stopReason: 'device_lost' })
    const silent = run(initialRecorderState(false, 'ready'), { type: 'START' }, { type: 'STOP' }, { type: 'STOPPED', hasAudio: false })
    expect(silent.phase).toBe('ready')
    const sudden = run(initialRecorderState(false, 'ready'), { type: 'START' }, { type: 'STOPPED', hasAudio: true })
    expect(sudden).toMatchObject({ phase: 'uploading', stopReason: 'interrupted' })
  })

  it('retries a failed upload and records again after saved, failed or interrupted', () => {
    const failed = run(initialRecorderState(false, 'uploading'), { type: 'UPLOAD_FAILED' })
    expect(failed.phase).toBe('failed')
    expect(isUnsaved(failed.phase)).toBe(true)
    expect(run(failed, { type: 'RETRY' }).phase).toBe('uploading')
    expect(run(failed, { type: 'RERECORD' }).phase).toBe('ready')
    expect(run(initialRecorderState(false, 'uploaded'), { type: 'RERECORD' }).phase).toBe('ready')
    expect(run(initialRecorderState(false, 'ready'), { type: 'INTERRUPTED_TAKE' }, { type: 'RERECORD' }).phase).toBe('ready')
  })

  it('ignores events that do not fit the phase (a late callback never moves a take backwards)', () => {
    const saved = initialRecorderState(false, 'uploaded')
    expect(run(saved, { type: 'START' })).toBe(saved)
    expect(run(saved, { type: 'UPLOAD_FAILED' })).toBe(saved)
    expect(run(saved, { type: 'STOP' })).toBe(saved)
    const idle = initialRecorderState()
    expect(run(idle, { type: 'START' })).toBe(idle)
    expect(run(idle, { type: 'UPLOADED' })).toBe(idle)
  })

  it('RELEASE closes only the microphone phases, never a take that holds audio', () => {
    expect(run(initialRecorderState(false, 'ready'), { type: 'RELEASE' }).phase).toBe('idle')
    expect(run(initialRecorderState(false, 'denied'), { type: 'RELEASE' }).phase).toBe('idle')
    expect(run(initialRecorderState(false, 'uploading'), { type: 'RELEASE' }).phase).toBe('uploading')
    expect(run(initialRecorderState(false, 'recording'), { type: 'RELEASE' }).phase).toBe('recording')
  })
})

describe('countdown', () => {
  afterEach(() => vi.useRealTimers())

  it('ticks whole seconds down and finishes once', () => {
    vi.useFakeTimers()
    const ticks: number[] = []
    const done = vi.fn()
    startCountdown({ seconds: 3, onTick: (s) => ticks.push(s), onDone: done })
    expect(ticks).toEqual([3])
    vi.advanceTimersByTime(1000)
    vi.advanceTimersByTime(1000)
    expect(ticks).toEqual([3, 2, 1])
    expect(done).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(ticks).toEqual([3, 2, 1, 0])
    expect(done).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5000)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('reads the clock, so a sleeping tab catches up in one tick', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    startCountdown({ seconds: 60, onDone: done })
    vi.setSystemTime(Date.now() + 61_000)
    vi.advanceTimersByTime(200)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('pauses and resumes without losing time, and stop cancels the done call', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    const c = startCountdown({ seconds: 10, onDone: done })
    vi.advanceTimersByTime(4000)
    c.pause()
    vi.advanceTimersByTime(30_000)
    expect(done).not.toHaveBeenCalled()
    expect(c.remainingMs()).toBe(6000)
    c.resume()
    vi.advanceTimersByTime(5800)
    expect(done).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(done).toHaveBeenCalledTimes(1)

    const stopped = vi.fn()
    const s = startCountdown({ seconds: 2, onDone: stopped })
    s.stop()
    vi.advanceTimersByTime(5000)
    expect(stopped).not.toHaveBeenCalled()
  })

  it('a zero-second countdown is done at once', () => {
    const done = vi.fn()
    startCountdown({ seconds: 0, onDone: done })
    expect(done).toHaveBeenCalledTimes(1)
  })
})
