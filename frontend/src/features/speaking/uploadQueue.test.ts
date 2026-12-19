import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FinalizeBody, Recording } from '../../api'
import { apiError, makeRecording } from '../../test/speakingFakes'
import { backoffMs, classifyUploadError, SegmentUploader, type UploadTransport } from './uploadQueue'

const blob = (text: string) => new Blob([text], { type: 'audio/webm;codecs=opus' })
const noHash = async () => undefined

interface Wire {
  puts: { seq: number; text: string }[]
  finalizes: FinalizeBody[]
  transport: UploadTransport
  failPut: (seq: number, errors: unknown[]) => void
  failFinalize: (errors: unknown[]) => void
  status: ReturnType<typeof vi.fn>
}

/** A transport that records what reaches the server and can be told to fail a request a given number of times. */
function wire(): Wire {
  const putErrors = new Map<number, unknown[]>()
  let finalizeErrors: unknown[] = []
  const puts: Wire['puts'] = []
  const finalizes: FinalizeBody[] = []
  const status = vi.fn(async (): Promise<Recording> => makeRecording())
  const transport: UploadTransport = {
    put: async (seq, bytes) => {
      const queued = putErrors.get(seq)
      if (queued && queued.length > 0) throw queued.shift()
      puts.push({ seq, text: await bytes.text() })
    },
    finalize: async (body) => {
      if (finalizeErrors.length > 0) throw finalizeErrors.shift()
      finalizes.push(body)
      return makeRecording({ status: 'COMPLETE', duration_ms: body.duration_ms, can_play: true })
    },
    status,
  }
  return {
    puts,
    finalizes,
    transport,
    status,
    failPut: (seq, errors) => putErrors.set(seq, [...errors]),
    failFinalize: (errors) => {
      finalizeErrors = [...errors]
    },
  }
}

const make = (over: ConstructorParameters<typeof SegmentUploader>[0] = {}) => new SegmentUploader({ hash: noHash, random: () => 0.5, isOnline: () => true, ...over })

afterEach(() => vi.useRealTimers())

describe('backoff', () => {
  it('doubles from one second up to a 30 second cap, with 20 percent jitter either way', () => {
    const mid = () => 0.5
    expect([1, 2, 3, 4, 5, 6, 9].map((n) => backoffMs(n, mid))).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000])
    expect(backoffMs(2, () => 0)).toBe(1600)
    expect(backoffMs(2, () => 1)).toBe(2400)
  })

  it('tells transient from permanent failures', () => {
    expect(classifyUploadError(apiError(0, undefined, { code: 'network_error' })).kind).toBe('transient')
    expect(classifyUploadError(apiError(503, 'assembly_failed')).kind).toBe('transient')
    expect(classifyUploadError(apiError(429, 'rate_limited')).kind).toBe('transient')
    expect(classifyUploadError(apiError(401)).kind).toBe('auth')
    expect(classifyUploadError(apiError(409, 'segments_missing', { data: { missing: [2, 5] } }))).toEqual({ kind: 'missing', seqs: [2, 5] })
    expect(classifyUploadError(apiError(409, 'upload_window_closed'))).toMatchObject({ kind: 'permanent', failure: { kind: 'locked', permanent: true } })
    expect(classifyUploadError(apiError(415, 'invalid_audio'))).toMatchObject({ kind: 'permanent', failure: { kind: 'rejected' } })
  })
})

describe('SegmentUploader', () => {
  it('uploads the slices in order, one at a time, then finalizes with the count, bytes and duration', async () => {
    const w = wire()
    const u = make()
    // Slices recorded before the take exists are held, then sent in order.
    u.enqueue(blob('aaaa'))
    u.enqueue(blob('bb'))
    u.attach(w.transport)
    u.enqueue(blob('cccccc'))
    u.stop(4321)
    await vi.waitFor(() => expect(u.getState().phase).toBe('done'))
    expect(w.puts).toEqual([
      { seq: 0, text: 'aaaa' },
      { seq: 1, text: 'bb' },
      { seq: 2, text: 'cccccc' },
    ])
    expect(w.finalizes).toEqual([{ segment_count: 3, total_bytes: 12, duration_ms: 4321 }])
    expect(u.getState()).toMatchObject({ sent: 3, total: 3, bytesSent: 12, bytesTotal: 12, stopped: true })
    expect(u.getState().recording?.status).toBe('COMPLETE')
  })

  it('ignores empty chunks and cuts a big chunk into consecutive slices', async () => {
    const w = wire()
    const u = make({ segmentMaxBytes: 4 })
    u.attach(w.transport)
    u.enqueue(new Blob([]))
    u.enqueue(blob('0123456789'))
    u.stop(1000)
    await vi.waitFor(() => expect(u.getState().phase).toBe('done'))
    expect(w.puts.map((p) => p.text)).toEqual(['0123', '4567', '89'])
    expect(w.finalizes[0]).toMatchObject({ segment_count: 3, total_bytes: 10 })
  })

  it('retries a network failure with backoff and keeps the order', async () => {
    vi.useFakeTimers()
    const w = wire()
    w.failPut(0, [apiError(0, undefined, { code: 'network_error' }), apiError(0, undefined, { code: 'network_error' })])
    const u = make()
    u.attach(w.transport)
    u.enqueue(blob('one'))
    u.enqueue(blob('two'))
    u.stop(2000)
    await vi.advanceTimersByTimeAsync(0)
    expect(u.getState().phase).toBe('retrying')
    expect(w.puts).toEqual([])
    await vi.advanceTimersByTimeAsync(1000)
    expect(u.getState().phase).toBe('retrying')
    await vi.advanceTimersByTimeAsync(2000)
    expect(u.getState().phase).toBe('done')
    expect(w.puts.map((p) => p.seq)).toEqual([0, 1])
  })

  it('stops after repeated server errors, keeps the audio, and resumes from what the server holds on retry', async () => {
    vi.useFakeTimers()
    const w = wire()
    // Slice 1 keeps failing; the server did store it in the end (a lost response), so retry must not send it again.
    w.failPut(1, [apiError(500), apiError(500), apiError(500)])
    w.status.mockResolvedValue(makeRecording({ received_seqs: [[0, 1]], next_seq: 2 }))
    const u = make({ maxServerRetries: 2 })
    u.attach(w.transport)
    for (const text of ['s0', 's1', 's2', 's3']) u.enqueue(blob(text))
    u.stop(9000)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(u.getState()).toMatchObject({ phase: 'failed', failure: { kind: 'server', permanent: false }, sent: 1 })

    await u.retry()
    await vi.advanceTimersByTimeAsync(1000)
    expect(u.getState().phase).toBe('done')
    expect(w.puts.map((p) => p.seq)).toEqual([0, 2, 3])
    expect(w.status).toHaveBeenCalledTimes(1)
    expect(w.finalizes[0]).toMatchObject({ segment_count: 4, total_bytes: 8 })
  })

  it('answers 409 segments_missing by sending exactly those slices again, then finalizes again', async () => {
    const w = wire()
    w.failFinalize([apiError(409, 'segments_missing', { data: { missing: [1] } })])
    const u = make()
    u.attach(w.transport)
    for (const text of ['a', 'b', 'c']) u.enqueue(blob(text))
    u.stop(3000)
    await vi.waitFor(() => expect(u.getState().phase).toBe('done'))
    expect(w.puts.map((p) => p.seq)).toEqual([0, 1, 2, 1])
    expect(w.finalizes).toHaveLength(1)
  })

  it('fails as incomplete when the server wants a slice that is no longer held', async () => {
    const w = wire()
    w.failFinalize([apiError(409, 'segments_missing', { data: { missing: [7] } })])
    const u = make()
    u.attach(w.transport)
    u.enqueue(blob('a'))
    u.stop(1000)
    await vi.waitFor(() => expect(u.getState().phase).toBe('failed'))
    expect(u.getState().failure).toMatchObject({ kind: 'incomplete', permanent: true })
  })

  it('waits while the browser is offline and goes on when it is back', async () => {
    const w = wire()
    let online = false
    const u = make({ isOnline: () => online })
    u.attach(w.transport)
    u.enqueue(blob('x'))
    u.stop(1000)
    await vi.waitFor(() => expect(u.getState().phase).toBe('offline'))
    expect(w.puts).toEqual([])
    online = true
    u.notifyOnline()
    await vi.waitFor(() => expect(u.getState().phase).toBe('done'))
    expect(w.puts.map((p) => p.seq)).toEqual([0])
  })

  it('blocks on a lost session without dropping the audio, and continues after retry', async () => {
    const w = wire()
    w.failPut(0, [apiError(401, undefined, { code: 'unauthenticated' })])
    const u = make()
    u.attach(w.transport)
    u.enqueue(blob('keep me'))
    u.stop(1000)
    await vi.waitFor(() => expect(u.getState().phase).toBe('blocked'))
    expect(u.getState().failure).toMatchObject({ kind: 'auth' })
    await u.retry()
    await vi.waitFor(() => expect(u.getState().phase).toBe('done'))
    expect(w.puts[0].text).toBe('keep me')
  })

  it('treats a closed exam as a permanent failure', async () => {
    const w = wire()
    w.failPut(0, [apiError(409, 'upload_window_closed')])
    const u = make()
    u.attach(w.transport)
    u.enqueue(blob('late'))
    await vi.waitFor(() => expect(u.getState().phase).toBe('failed'))
    expect(u.getState().failure).toEqual({ kind: 'locked', reason: 'upload_window_closed', permanent: true })
  })

  it('does nothing after dispose', async () => {
    const w = wire()
    const u = make()
    u.attach(w.transport)
    u.dispose()
    u.enqueue(blob('ignored'))
    u.stop(1)
    await new Promise((r) => setTimeout(r, 20))
    expect(w.puts).toEqual([])
  })
})
