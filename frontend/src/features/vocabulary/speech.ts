import type { VocabAccent } from '../../api'

/**
 * Pronunciation, phase A (architecture 3.3): a small SpeechSource over the browser's speech synthesis. Plain TypeScript;
 * the browser objects are injected so tests and other platforms can supply their own.
 */

export type SpeechState = 'idle' | 'playing' | 'ended' | 'error'

export interface SpeechRequest {
  text: string
  accent: VocabAccent
  /** 0.5 .. 2 (the learner's speech_rate setting). */
  rate: number
}

export interface SpeechSource {
  /** False when the browser cannot speak: hide or disable the control instead of failing. */
  supported(): boolean
  play(request: SpeechRequest, onState: (state: SpeechState) => void): void
  stop(): void
}

/** The parts of SpeechSynthesisVoice that are used. */
export interface VoiceLike {
  lang: string
  name: string
}

/** A voice for the accent (en-GB, en-AU, en-US); else any English voice; else null (the browser default speaks). */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], accent: VocabAccent): V | null {
  const norm = (l: string) => l.replace('_', '-').toLowerCase()
  const exact = voices.find((v) => norm(v.lang) === accent.toLowerCase())
  if (exact) return exact
  return voices.find((v) => norm(v.lang).startsWith('en')) ?? null
}

export function clampRate(rate: number): number {
  return Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1
}

interface UtteranceLike {
  lang: string
  rate: number
  voice: unknown
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}

export interface SynthLike {
  speak(u: never): void
  cancel(): void
  getVoices(): VoiceLike[]
  addEventListener?(type: 'voiceschanged', listener: () => void): void
}

export type UtteranceCtor = new (text: string) => UtteranceLike

export class SynthSpeechSource implements SpeechSource {
  private voices: VoiceLike[] = []
  private token = 0
  private readonly synth: SynthLike | null
  private readonly Utterance: UtteranceCtor | null

  constructor(synth: SynthLike | null, Utterance: UtteranceCtor | null) {
    this.synth = synth
    this.Utterance = Utterance
    // Voices load asynchronously in most browsers.
    this.refreshVoices()
    synth?.addEventListener?.('voiceschanged', () => this.refreshVoices())
  }

  private refreshVoices() {
    try {
      this.voices = this.synth?.getVoices() ?? []
    } catch {
      this.voices = []
    }
  }

  supported(): boolean {
    return this.synth !== null && this.Utterance !== null
  }

  play(request: SpeechRequest, onState: (state: SpeechState) => void): void {
    if (!this.synth || !this.Utterance) {
      onState('error')
      return
    }
    const mine = ++this.token
    const emit = (s: SpeechState) => {
      if (mine === this.token) onState(s)
    }
    try {
      this.synth.cancel()
      if (this.voices.length === 0) this.refreshVoices()
      const u = new this.Utterance(request.text)
      u.lang = request.accent
      u.rate = clampRate(request.rate)
      const voice = pickVoice(this.voices, request.accent)
      if (voice) {
        u.voice = voice
        u.lang = voice.lang
      }
      u.onstart = () => emit('playing')
      u.onend = () => emit('ended')
      u.onerror = () => emit('error')
      this.synth.speak(u as never)
      emit('playing')
    } catch {
      emit('error')
    }
  }

  stop(): void {
    this.token++
    try {
      this.synth?.cancel()
    } catch {
      /* nothing to stop */
    }
  }
}

/** The browser source; supported() is false where speechSynthesis does not exist. */
export function createBrowserSpeechSource(): SpeechSource {
  const w = typeof window === 'undefined' ? null : window
  const synth = w && 'speechSynthesis' in w ? (w.speechSynthesis as unknown as SynthLike) : null
  const Ctor = w && 'SpeechSynthesisUtterance' in w ? (w.SpeechSynthesisUtterance as unknown as UtteranceCtor) : null
  return new SynthSpeechSource(synth, Ctor)
}

/**
 * iOS Safari stays silent until the first utterance of a page is spoken inside a tap or key press, and the games and
 * flashcards read new words from timers. Call once at start-up: the learner's first tap or key speaks an inaudible
 * utterance, which unlocks speech for the rest of the page.
 */
export function installSpeechUnlock(): void {
  if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return
  const unlock = () => {
    window.removeEventListener('click', unlock, true)
    window.removeEventListener('keydown', unlock, true)
    try {
      const silent = new window.SpeechSynthesisUtterance(' ')
      silent.volume = 0
      window.speechSynthesis.speak(silent)
    } catch {
      /* speech stays unavailable; the play buttons still work */
    }
  }
  // Capture phase: before the tapped control's own handler, still inside the gesture.
  window.addEventListener('click', unlock, true)
  window.addEventListener('keydown', unlock, true)
}
