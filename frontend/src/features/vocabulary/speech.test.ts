import { describe, expect, it, vi } from 'vitest'
import { clampRate, installSpeechUnlock, pickVoice, SynthSpeechSource, type SynthLike, type VoiceLike } from './speech'

const voices: VoiceLike[] = [
  { lang: 'de-DE', name: 'Hans' },
  { lang: 'en_US', name: 'Sam' },
  { lang: 'en-GB', name: 'Daniel' },
  { lang: 'en-AU', name: 'Karen' },
]

describe('pickVoice', () => {
  it('prefers the accent, then any English voice, then nothing', () => {
    expect(pickVoice(voices, 'en-GB')?.name).toBe('Daniel')
    expect(pickVoice(voices, 'en-AU')?.name).toBe('Karen')
    expect(pickVoice(voices, 'en-US')?.name).toBe('Sam')
    expect(pickVoice([voices[0], voices[1]], 'en-GB')?.name).toBe('Sam')
    expect(pickVoice([voices[0]], 'en-GB')).toBeNull()
    expect(pickVoice([], 'en-GB')).toBeNull()
  })
  it('keeps the rate in a sane range', () => {
    expect(clampRate(0.1)).toBe(0.5)
    expect(clampRate(5)).toBe(2)
    expect(clampRate(Number.NaN)).toBe(1)
    expect(clampRate(1.25)).toBe(1.25)
  })
})

class FakeUtterance {
  lang = ''
  rate = 1
  voice: unknown = null
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  text: string
  constructor(text: string) {
    this.text = text
  }
}

function setup(over: Partial<SynthLike> = {}) {
  const spoken: FakeUtterance[] = []
  const listeners: (() => void)[] = []
  let current: VoiceLike[] = []
  const synth: SynthLike = {
    speak: (u) => void spoken.push(u as unknown as FakeUtterance),
    cancel: vi.fn(),
    getVoices: () => current,
    addEventListener: (_t, l) => void listeners.push(l),
    ...over,
  }
  const source = new SynthSpeechSource(synth, FakeUtterance)
  return { source, spoken, synth, setVoices: (v: VoiceLike[]) => { current = v; listeners.forEach((l) => l()) } }
}

describe('SynthSpeechSource', () => {
  it('speaks with the accent voice, the learner rate and reports the state', () => {
    const { source, spoken, setVoices } = setup()
    setVoices(voices) // voices arrive asynchronously
    const states: string[] = []
    source.play({ text: 'abate', accent: 'en-AU', rate: 0.8 }, (s) => states.push(s))
    expect(spoken).toHaveLength(1)
    expect(spoken[0]).toMatchObject({ text: 'abate', lang: 'en-AU', rate: 0.8 })
    expect((spoken[0].voice as VoiceLike).name).toBe('Karen')
    spoken[0].onend?.()
    expect(states).toEqual(['playing', 'ended'])
  })

  it('still speaks (browser default voice) when no voices are listed, and reports errors without throwing', () => {
    const { source, spoken } = setup()
    const states: string[] = []
    source.play({ text: 'abate', accent: 'en-GB', rate: 1 }, (s) => states.push(s))
    expect(spoken[0]).toMatchObject({ lang: 'en-GB', voice: null })
    spoken[0].onerror?.()
    expect(states.at(-1)).toBe('error')
  })

  it('ignores callbacks of a replaced utterance and survives a throwing engine', () => {
    const { source, spoken } = setup()
    const first: string[] = []
    source.play({ text: 'a', accent: 'en-GB', rate: 1 }, (s) => first.push(s))
    source.play({ text: 'b', accent: 'en-GB', rate: 1 }, () => undefined)
    spoken[0].onend?.()
    expect(first).toEqual(['playing'])
    const broken = setup({ speak: () => { throw new Error('blocked') } })
    const states: string[] = []
    expect(() => broken.source.play({ text: 'x', accent: 'en-GB', rate: 1 }, (s) => states.push(s))).not.toThrow()
    expect(states).toEqual(['error'])
  })

  it('reports unsupported browsers', () => {
    const none = new SynthSpeechSource(null, null)
    expect(none.supported()).toBe(false)
    const states: string[] = []
    none.play({ text: 'x', accent: 'en-GB', rate: 1 }, (s) => states.push(s))
    expect(states).toEqual(['error'])
  })
})

describe('installSpeechUnlock', () => {
  it('speaks one silent utterance on the first tap only', () => {
    const spoken: { text: string; volume?: number }[] = []
    vi.stubGlobal('speechSynthesis', { speak: (u: { text: string; volume?: number }) => spoken.push(u) })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        volume = 1
        text: string
        constructor(text: string) {
          this.text = text
        }
      },
    )
    installSpeechUnlock()
    expect(spoken).toHaveLength(0)
    document.body.click()
    document.body.click()
    expect(spoken).toHaveLength(1)
    expect(spoken[0]).toMatchObject({ text: ' ', volume: 0 })
    vi.unstubAllGlobals()
  })
})
