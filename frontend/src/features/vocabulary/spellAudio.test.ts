import { describe, expect, it } from 'vitest'
import type { SpellUtterance } from '../../api'
import { playUtterances, scaledPause, slowRate, transcriptOf } from './spellAudio'
import type { SpeechRequest, SpeechSource, SpeechState } from './speech'

const utterances: SpellUtterance[] = [
  { text: 'double seven', pause_ms: 300 },
  { text: 'oh', pause_ms: 200 },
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
    expect(waits).toEqual([300, 200])
    expect(states).toEqual(['playing', 'ended'])
  })

  it('slow playback scales the rate and the pauses', async () => {
    const { source, calls } = fakeSource()
    const waits: number[] = []
    await playUtterances(source, utterances, { accent: 'en-GB', rate: 1, slow: true, wait: async (ms) => void waits.push(ms) }).done
    expect(calls[0].rate).toBeCloseTo(0.7)
    expect(waits).toEqual([480, 320])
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
