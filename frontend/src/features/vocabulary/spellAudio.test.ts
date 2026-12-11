import { describe, expect, it } from 'vitest'
import type { SpellUtterance } from '../../api'
import { mergeFastRuns, playUtterances, scaledPause, slowRate, transcriptOf } from './spellAudio'
import type { SpeechRequest, SpeechSource, SpeechState } from './speech'

const utterances: SpellUtterance[] = [
  { text: 'double seven', pause_ms: 600 },
  { text: 'oh', pause_ms: 500 },
  { text: 'nine', pause_ms: 100 },
]

function fakeSource(supported = true, fail: string | null = null) {
  const calls: SpeechRequest[] = []
  const source: SpeechSource = {
    supported: () => supported,
    play(req, onState: (s: SpeechState) => void) {
      calls.push(req)
      queueMicrotask(() => onState(req.text === fail ? 'error' : 'ended'))
    },
    stop() {
      calls.push({ text: '<stop>', accent: 'en-GB', rate: 1 })
    },
  }
  return { source, calls }
}

describe('spellAudio', () => {
  it('speaks every utterance in order and waits the pause between them (not after the last)', async () => {
    const { source, calls } = fakeSource()
    const waits: number[] = []
    const states: string[] = []
    const p = playUtterances(source, utterances, { accent: 'en-AU', rate: 1, slow: false, wait: async (ms) => void waits.push(ms), onState: (s) => states.push(s) })
    expect(await p.done).toBe('done')
    expect(calls.map((c) => c.text)).toEqual(['double seven', 'oh', 'nine'])
    expect(calls.every((c) => c.accent === 'en-AU' && c.rate === 1)).toBe(true)
    expect(waits).toEqual([600, 500])
    expect(states).toEqual(['playing', 'ended'])
  })

  it('slow playback scales the rate and the pauses', async () => {
    const { source, calls } = fakeSource()
    const waits: number[] = []
    await playUtterances(source, utterances, { accent: 'en-GB', rate: 1, slow: true, wait: async (ms) => void waits.push(ms) }).done
    expect(calls[0].rate).toBeCloseTo(0.7)
    expect(waits).toEqual([960, 800])
    expect(slowRate(0.5)).toBe(0.5)
    expect(scaledPause(100, true)).toBe(160)
  })

  it('reports an unsupported source and a failing utterance as errors', async () => {
    expect(await playUtterances(fakeSource(false).source, utterances, { accent: 'en-GB', rate: 1, slow: false }).done).toBe('error')
    expect(await playUtterances(fakeSource(true, 'oh').source, utterances, { accent: 'en-GB', rate: 1, slow: false, wait: async () => undefined }).done).toBe('error')
  })

  it('cancel stops the source and ends the playback while a pause is running', async () => {
    const { source, calls } = fakeSource()
    const p = playUtterances(source, utterances, { accent: 'en-GB', rate: 1, slow: false, wait: () => new Promise(() => undefined) })
    await new Promise((r) => setTimeout(r, 5))
    p.cancel()
    expect(await p.done).toBe('cancelled')
    expect(calls.map((c) => c.text)).toEqual(['double seven', '<stop>'])
  })

  it('the transcript is the spoken texts in order', () => {
    expect(transcriptOf(utterances)).toBe('double seven · oh · nine')
  })
})

describe('mergeFastRuns', () => {
  it('speaks letters separated by short pauses as one phrase and keeps long pauses as breaks', () => {
    expect(
      mergeFastRuns([
        { text: 'tee', pause_ms: 260 },
        { text: 'aitch', pause_ms: 260 },
        { text: 'oh', pause_ms: 800 },
        { text: 'em', pause_ms: 260 },
      ]),
    ).toEqual([
      { text: 'tee, aitch, oh', pause_ms: 800 },
      { text: 'em', pause_ms: 260 },
    ])
  })

  it('plays fast runs in one utterance at normal speed but keeps one per letter when slow', async () => {
    const fast = [{ text: 'a', pause_ms: 260 }, { text: 'b', pause_ms: 260 }, { text: 'c', pause_ms: 0 }]
    const normal = fakeSource()
    await playUtterances(normal.source, fast, { accent: 'en-GB', rate: 1, slow: false, wait: async () => undefined }).done
    expect(normal.calls.map((c) => c.text)).toEqual(['a, b, c'])
    const slow = fakeSource()
    await playUtterances(slow.source, fast, { accent: 'en-GB', rate: 1, slow: true, wait: async () => undefined }).done
    expect(slow.calls.map((c) => c.text)).toEqual(['a', 'b', 'c'])
  })
})
