import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeMediaRecorder, makeEnv, makeStream } from '../../test/speakingFakes'
import { CaptureError, checkSupport, openMicrophone, problemOf, resolveMimeType, TakeRecorder } from './capture'

beforeEach(() => FakeMediaRecorder.reset())
afterEach(() => vi.useRealTimers())

const asStream = (s: ReturnType<typeof makeStream>) => s as unknown as MediaStream

describe('support checks', () => {
  it('reports an insecure page, a browser without MediaRecorder or getUserMedia, and a usable one', () => {
    expect(checkSupport({ ...makeEnv().env, isSecureContext: false })).toBe('insecure')
    expect(checkSupport(makeEnv({ recorder: false }).env)).toBe('unsupported')
    expect(checkSupport({})).toBe('unsupported')
    expect(checkSupport(makeEnv().env)).toBeNull()
  })

  it('maps getUserMedia rejections to something the student can act on', () => {
    expect(problemOf({ name: 'NotAllowedError' })).toBe('denied')
    expect(problemOf({ name: 'SecurityError' })).toBe('denied')
    expect(problemOf({ name: 'NotFoundError' })).toBe('no_device')
    expect(problemOf({ name: 'NotReadableError' })).toBe('no_device')
    expect(problemOf({ name: 'TypeError' })).toBe('unsupported')
    expect(problemOf(new Error('?'))).toBe('no_device')
  })

  it('openMicrophone throws a CaptureError with the problem', async () => {
    await expect(openMicrophone(makeEnv({ failWith: 'NotAllowedError' }).env)).rejects.toMatchObject({ problem: 'denied' })
    await expect(openMicrophone(makeEnv({ recorder: false }).env)).rejects.toBeInstanceOf(CaptureError)
    const ok = makeEnv()
    await expect(openMicrophone(ok.env)).resolves.toBeDefined()
    expect(ok.getUserMedia).toHaveBeenCalledWith({ audio: true })
  })
})

describe('resolveMimeType', () => {
  it('uses the preference list at runtime', () => {
    const { env } = makeEnv()
    expect(resolveMimeType(env, asStream(makeStream()))).toBe('audio/webm;codecs=opus')
    FakeMediaRecorder.supported = new Set(['audio/mp4'])
    expect(resolveMimeType(env, asStream(makeStream()))).toBe('audio/mp4')
    FakeMediaRecorder.supported = new Set(['audio/ogg;codecs=opus'])
    expect(resolveMimeType(env, asStream(makeStream()))).toBe('audio/ogg;codecs=opus')
  })

  it('falls back to the browser default when the server accepts it, else it is unsupported', () => {
    const { env } = makeEnv()
    FakeMediaRecorder.supported = new Set()
    FakeMediaRecorder.defaultType = 'audio/webm'
    expect(resolveMimeType(env, asStream(makeStream()))).toBe('audio/webm')
    FakeMediaRecorder.defaultType = 'video/webm'
    expect(() => resolveMimeType(env, asStream(makeStream()))).toThrow(CaptureError)
    FakeMediaRecorder.defaultType = ''
    expect(() => resolveMimeType(env, asStream(makeStream()))).toThrow(CaptureError)
  })
})

function take(opts: { limitMs?: number; now?: () => number } = {}) {
  const { env } = makeEnv()
  const stream = makeStream()
  const chunks: string[] = []
  const ended: { durationMs: number; reason: string }[] = []
  const recorder = new TakeRecorder(
    env,
    asStream(stream),
    { onChunk: (b) => void b.text().then((t) => chunks.push(t)), onEnded: (info) => ended.push(info) },
    { mimeType: 'audio/webm;codecs=opus', timesliceMs: 5000, limitMs: opts.limitMs ?? 0, now: opts.now },
  )
  return { recorder, stream, chunks, ended, fake: FakeMediaRecorder.last() }
}

describe('TakeRecorder', () => {
  it('records in time slices, delivers non-empty chunks and stops the microphone when stopped', async () => {
    const t = take()
    t.recorder.start()
    expect(t.fake.state).toBe('recording')
    expect(t.fake.timeslice).toBe(5000)
    t.fake.emit('abc')
    t.fake.ondataavailable?.({ data: new Blob([]) })
    t.recorder.stop('user')
    expect(t.ended).toHaveLength(1)
    expect(t.ended[0].reason).toBe('user')
    expect(t.stream.tracks.every((x) => x.stopped)).toBe(true)
    await vi.waitFor(() => expect(t.chunks).toEqual(['abc']))
  })

  it('ends with device_lost when the microphone track ends, keeping what was captured', () => {
    const t = take()
    t.recorder.start()
    t.fake.emit('kept')
    t.stream.tracks[0].onended?.()
    expect(t.ended.map((e) => e.reason)).toEqual(['device_lost'])
    expect(t.stream.tracks[0].stopped).toBe(true)
  })

  it('ends as interrupted when the browser stops the recorder or reports an error', () => {
    const a = take()
    a.recorder.start()
    a.fake.stop()
    expect(a.ended.map((e) => e.reason)).toEqual(['interrupted'])
    const b = take()
    b.recorder.start()
    b.fake.onerror?.()
    expect(b.ended.map((e) => e.reason)).toEqual(['interrupted'])
    expect(b.stream.tracks[0].stopped).toBe(true)
  })

  it('stops by itself at the time limit and reports it once', () => {
    vi.useFakeTimers()
    const t = take({ limitMs: 60_000 })
    t.recorder.start()
    vi.advanceTimersByTime(59_999)
    expect(t.ended).toHaveLength(0)
    vi.advanceTimersByTime(2)
    expect(t.ended.map((e) => e.reason)).toEqual(['limit'])
    t.recorder.stop('user')
    expect(t.ended).toHaveLength(1)
  })

  it('does not count paused time, and the limit waits while paused', () => {
    let clock = 1_000_000
    vi.useFakeTimers()
    const t = take({ limitMs: 10_000, now: () => clock })
    t.recorder.start()
    clock += 4000
    vi.advanceTimersByTime(4000)
    t.recorder.pause()
    expect(t.fake.state).toBe('paused')
    clock += 60_000
    vi.advanceTimersByTime(60_000)
    expect(t.ended).toHaveLength(0)
    expect(t.recorder.elapsedMs()).toBe(4000)
    t.recorder.resume()
    clock += 6000
    vi.advanceTimersByTime(6001)
    expect(t.ended.map((e) => e.reason)).toEqual(['limit'])
    expect(t.ended[0].durationMs).toBe(10_000)
  })

  it('dispose stops the tracks even before the first chunk', () => {
    const t = take()
    t.recorder.start()
    t.recorder.dispose()
    expect(t.stream.tracks[0].stopped).toBe(true)
  })
})
