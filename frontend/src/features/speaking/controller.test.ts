import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiError, FakeMediaRecorder, makeApi, makeEnv, makeRecording, META } from '../../test/speakingFakes'
import { SpeakingController, type SpeakingQuestion } from './controller'

const Q1: SpeakingQuestion = { id: 'SQ1', part: 1, prepSeconds: 0, responseSeconds: 60, maxDurationMs: 70_000 }
const Q2: SpeakingQuestion = { id: 'SQ2', part: 1, prepSeconds: 0, responseSeconds: 60, maxDurationMs: 70_000 }

beforeEach(() => FakeMediaRecorder.reset())

function setup(opts: { api?: ReturnType<typeof makeApi>; env?: ReturnType<typeof makeEnv> } = {}) {
  const api = opts.api ?? makeApi()
  const mic = opts.env ?? makeEnv()
  const saved: [string, boolean][] = []
  const ctl = new SpeakingController('ATT1', { api, env: mic.env, isOnline: () => true, newId: () => 'client-1', onSaved: (id, ok) => saved.push([id, ok]) })
  return { api, mic, ctl, saved, take: (id = 'SQ1') => ctl.getSnapshot().takes[id] }
}

/** Mic check, then a running take with two chunks recorded. */
async function recording(ctx: ReturnType<typeof setup>, question = Q1) {
  await ctx.ctl.load()
  await ctx.ctl.checkMic()
  await ctx.ctl.start(question)
  const rec = FakeMediaRecorder.last()
  rec.emit('chunk-0')
  rec.emit('chunk-1')
  return rec
}

describe('microphone check', () => {
  it('asks once, verifies a recording type exists and lets go of the microphone again', async () => {
    const c = setup()
    expect(c.ctl.getSnapshot().mic.phase).toBe('idle')
    await c.ctl.checkMic()
    expect(c.ctl.getSnapshot().mic.phase).toBe('ready')
    expect(c.mic.streams).toHaveLength(1)
    expect(c.mic.streams[0].tracks[0].stopped).toBe(true)
  })

  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'no_device'],
  ])('%s becomes %s and a second try is possible', async (name, phase) => {
    const c = setup({ env: makeEnv({ failWith: name }) })
    await c.ctl.checkMic()
    expect(c.ctl.getSnapshot().mic.phase).toBe(phase)
    await c.ctl.checkMic()
    expect(c.mic.getUserMedia).toHaveBeenCalledTimes(2)
  })

  it('knows an unsupported browser and an insecure page before any click', () => {
    expect(setup({ env: makeEnv({ recorder: false }) }).ctl.getSnapshot().mic.phase).toBe('unsupported')
    expect(setup({ env: makeEnv({ secure: false }) }).ctl.getSnapshot().mic.phase).toBe('insecure')
  })

  it('is unsupported when the browser can only record a type the server does not take', async () => {
    FakeMediaRecorder.supported = new Set()
    FakeMediaRecorder.defaultType = 'video/webm'
    const c = setup()
    await c.ctl.checkMic()
    expect(c.ctl.getSnapshot().mic.phase).toBe('unsupported')
    expect(c.mic.streams[0].tracks[0].stopped).toBe(true)
  })
})

describe('a take', () => {
  it('records, uploads slices in order with the recorder type, finalizes and marks the question saved', async () => {
    const c = setup()
    const rec = await recording(c)
    expect(c.take().state.phase).toBe('recording')
    expect(c.ctl.getSnapshot().activeId).toBe('SQ1')
    expect(rec.mimeType).toBe('audio/webm;codecs=opus')
    expect(c.api.create).toHaveBeenCalledWith('ATT1', { question_id: 'SQ1', client_recording_id: 'client-1', mime_type: 'audio/webm;codecs=opus' })

    c.ctl.stop()
    // The fake recorder reports its end at once, so the take goes straight on to uploading.
    expect(c.take().state.phase).toBe('uploading')
    await vi.waitFor(() => expect(c.take().state.phase).toBe('uploaded'))
    expect(c.api.put.mock.calls.map((call) => [call[0], call[1], call[3]])).toEqual([
      ['REC1', 0, 'audio/webm;codecs=opus'],
      ['REC1', 1, 'audio/webm;codecs=opus'],
    ])
    expect(c.api.finalize).toHaveBeenCalledWith('REC1', expect.objectContaining({ segment_count: 2, total_bytes: 14 }))
    expect(c.saved).toEqual([['SQ1', true]])
    expect(c.take().recording?.status).toBe('COMPLETE')
    expect(c.ctl.getSnapshot().activeId).toBeNull()
    expect(c.mic.streams[c.mic.streams.length - 1].tracks[0].stopped).toBe(true)
    expect(c.ctl.hasUnsaved()).toBe(false)
  })

  it('keeps recording while the take is being created and retries a network failure with the same idempotency key', async () => {
    vi.useFakeTimers()
    try {
      const api = makeApi()
      api.create.mockRejectedValueOnce(apiError(0, undefined, { code: 'network_error' }))
      const c = setup({ api })
      await c.ctl.checkMic()
      await c.ctl.start(Q1)
      FakeMediaRecorder.last().emit('early')
      await vi.advanceTimersByTimeAsync(2000)
      expect(c.api.create).toHaveBeenCalledTimes(2)
      expect(c.api.create.mock.calls[0][1].client_recording_id).toBe(c.api.create.mock.calls[1][1].client_recording_id)
      expect(c.take().state.phase).toBe('recording')
      c.ctl.stop()
      await vi.waitFor(() => expect(c.take().state.phase).toBe('uploaded'))
      expect(c.api.put).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['take_limit_reached', 'take_limit'],
    ['recording_in_progress', 'in_progress'],
    ['attempt_closed', 'closed'],
    ['out_of_order', 'out_of_order'],
  ])('%s drops the audio, releases the microphone and tells the student (%s)', async (reason, problem) => {
    const api = makeApi({ create: vi.fn(async () => Promise.reject(apiError(409, reason))) })
    const c = setup({ api })
    await c.ctl.checkMic()
    await c.ctl.start(Q1)
    await vi.waitFor(() => expect(c.take().problem).toBe(problem))
    expect(c.take().state.phase).toBe('ready')
    expect(c.api.put).not.toHaveBeenCalled()
    expect(c.mic.streams[c.mic.streams.length - 1].tracks[0].stopped).toBe(true)
    expect(c.ctl.getSnapshot().activeId).toBeNull()
  })

  it('does not start a second take while one is open, and refuses past max_takes without a request', async () => {
    const api = makeApi({ list: vi.fn(async () => ({ data: [], meta: { ...META, max_takes: 1 } })) })
    const c = setup({ api })
    await recording(c)
    await c.ctl.start(Q2)
    expect(c.api.create).toHaveBeenCalledTimes(1)
    c.ctl.stop()
    await vi.waitFor(() => expect(c.take().state.phase).toBe('uploaded'))
    await c.ctl.rerecord('SQ1')
    expect(c.take().problem).toBe('take_limit')
    expect(c.take().state.phase).toBe('uploaded')
  })

  it('shows a failed upload, keeps the audio and uploads the rest when Retry is pressed', async () => {
    const api = makeApi()
    api.put.mockRejectedValueOnce(apiError(415, 'invalid_audio'))
    const c = setup({ api })
    await recording(c)
    c.ctl.stop()
    await vi.waitFor(() => expect(c.take().state.phase).toBe('failed'))
    expect(c.take().upload?.failure).toMatchObject({ kind: 'rejected', permanent: true })
    expect(c.ctl.hasUnsaved()).toBe(true)
    expect(await c.ctl.flush(50)).toBe(false)
    c.ctl.retry('SQ1')
    await vi.waitFor(() => expect(c.take().state.phase).toBe('uploaded'))
    expect(c.saved).toEqual([['SQ1', true]])
    expect(await c.ctl.flush(50)).toBe(true)
  })

  it('a lost microphone ends the take but keeps and uploads what was recorded', async () => {
    const c = setup()
    await recording(c)
    c.mic.streams[c.mic.streams.length - 1].tracks[0].onended?.()
    expect(c.take().state.stopReason).toBe('device_lost')
    await vi.waitFor(() => expect(c.take().state.phase).toBe('uploaded'))
    expect(c.api.finalize).toHaveBeenCalledTimes(1)
  })

  it('stops by itself at the response limit', async () => {
    vi.useFakeTimers()
    try {
      const c = setup()
      await c.ctl.checkMic()
      await c.ctl.start({ ...Q1, responseSeconds: 5, maxDurationMs: 15_000 })
      FakeMediaRecorder.last().emit('x')
      expect(c.take().limitMs).toBe(5000)
      await vi.advanceTimersByTimeAsync(5100)
      expect(c.take().state.stopReason).toBe('limit')
      await vi.waitFor(() => expect(c.take().state.phase).toBe('uploaded'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('a take with no audio goes back to ready without an upload', async () => {
    const c = setup()
    await c.ctl.checkMic()
    await c.ctl.start(Q1)
    c.ctl.stop()
    await vi.waitFor(() => expect(c.take().state.phase).toBe('ready'))
    expect(c.api.put).not.toHaveBeenCalled()
    expect(c.api.finalize).not.toHaveBeenCalled()
  })

  it('release (unmount, navigation) stops the recorder and the tracks, and the recording is still finalized', async () => {
    const c = setup()
    await recording(c)
    const stream = c.mic.streams[c.mic.streams.length - 1]
    c.ctl.release()
    expect(stream.tracks[0].stopped).toBe(true)
    expect(FakeMediaRecorder.last().state).toBe('inactive')
    await vi.waitFor(() => expect(c.api.finalize).toHaveBeenCalledTimes(1))
  })

  it('release closes a microphone that was opened for the preparation time', async () => {
    const c = setup()
    expect(await c.ctl.arm()).toBe(true)
    const stream = c.mic.streams[0]
    expect(stream.tracks[0].stopped).toBe(false)
    c.ctl.release()
    expect(stream.tracks[0].stopped).toBe(true)
  })

  it('an armed microphone is used by the start (one prompt), and refused permission is reported', async () => {
    const c = setup()
    await c.ctl.checkMic()
    await c.ctl.arm()
    await c.ctl.start(Q1)
    expect(c.mic.getUserMedia).toHaveBeenCalledTimes(2)
    const denied = setup({ env: makeEnv({ failWith: 'NotAllowedError' }) })
    expect(await denied.ctl.arm()).toBe(false)
    expect(denied.ctl.getSnapshot().mic.phase).toBe('idle')
  })

  it('a microphone refused at start flips the check to denied and leaves the question ready', async () => {
    const c = setup()
    await c.ctl.checkMic()
    c.mic.getUserMedia.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }))
    await c.ctl.start(Q1)
    expect(c.ctl.getSnapshot().mic.phase).toBe('denied')
    expect(c.take().state.phase).toBe('ready')
    expect(c.take().starting).toBe(false)
  })

  it('pause exists only when the mode allows it', async () => {
    const api = makeApi({ list: vi.fn(async () => ({ data: [], meta: { ...META, pausable: true } })) })
    const c = setup({ api })
    await recording(c)
    c.ctl.pause()
    expect(c.take().state.phase).toBe('paused')
    expect(FakeMediaRecorder.last().state).toBe('paused')
    c.ctl.resume()
    expect(c.take().state.phase).toBe('recording')

    const fixed = setup()
    await recording(fixed)
    fixed.ctl.pause()
    expect(fixed.take().state.phase).toBe('recording')
  })
})

describe('after a reload', () => {
  it('shows a complete take as saved and counts the takes used', async () => {
    const api = makeApi({
      list: vi.fn(async () => ({
        data: [makeRecording({ id: 'OLD', take_no: 1, status: 'DISCARDED' }), makeRecording({ id: 'RECX', take_no: 2, status: 'COMPLETE', duration_ms: 31_000, can_play: true })],
        meta: META,
      })),
    })
    const c = setup({ api })
    await c.ctl.load()
    expect(c.take()).toMatchObject({ takeNo: 2, durationMs: 31_000 })
    expect(c.take().state.phase).toBe('uploaded')
    expect(c.saved).toEqual([['SQ1', true]])
  })

  it('reports a take whose audio is gone as incomplete and lets the student record again', async () => {
    const api = makeApi({ list: vi.fn(async () => ({ data: [makeRecording({ id: 'RECX', status: 'UPLOADING', received_seqs: [[0, 3]], next_seq: 4 })], meta: META })) })
    const c = setup({ api })
    await c.ctl.load()
    expect(c.take().state.phase).toBe('interrupted')
    expect(c.take().incomplete).toBe(true)
    expect(c.saved).toEqual([])
    await c.ctl.rerecord('SQ1')
    expect(api.discard).toHaveBeenCalledWith('RECX')
    expect(c.take().state.phase).toBe('ready')
    expect(c.take().incomplete).toBe(false)
  })

  it('does not overwrite a take that is running in this page', async () => {
    const api = makeApi()
    const c = setup({ api })
    await recording(c)
    api.list.mockResolvedValueOnce({ data: [makeRecording({ id: 'RECX', status: 'COMPLETE' })], meta: META })
    await c.ctl.load()
    expect(c.take().state.phase).toBe('recording')
  })

  it('survives a failed list: the workspace still opens', async () => {
    const api = makeApi({ list: vi.fn(async () => Promise.reject(apiError(500))) })
    const c = setup({ api })
    await c.ctl.load()
    expect(c.ctl.getSnapshot()).toMatchObject({ loaded: true, loadFailed: true })
  })

  it('record again stops with a message when the old take cannot be removed', async () => {
    const api = makeApi({
      list: vi.fn(async () => ({ data: [makeRecording({ id: 'RECX', status: 'COMPLETE' })], meta: META })),
      discard: vi.fn(async () => Promise.reject(apiError(409, 'recording_locked'))),
    })
    const c = setup({ api })
    await c.ctl.load()
    await c.ctl.rerecord('SQ1')
    expect(c.take().problem).toBe('discard_failed')
    expect(c.take().state.phase).toBe('uploaded')
  })
})
