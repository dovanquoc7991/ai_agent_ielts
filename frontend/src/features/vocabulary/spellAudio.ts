import type { SpellUtterance, VocabAccent } from '../../api'
import type { SpeechSource, SpeechState } from './speech'
import { clampRate } from './speech'

/**
 * VT-4 audio, synthesis only (architecture 3.3/3.4): speaks the server `utterances` one after another through a
 * SpeechSource, waiting each `pause_ms` between them. Plain TypeScript; the source and the timer are injected.
 * Playback is started only by the caller after a user tap (SPL-53).
 */

/** "Slow" playback: speech at 70% of the learner's rate and every pause 1.6 times longer (SPL-12). */
export const SLOW_RATE_FACTOR = 0.7
export const SLOW_PAUSE_FACTOR = 1.6

export type PlayOutcome = 'done' | 'cancelled' | 'error'

export interface SpellPlayOptions {
  accent: VocabAccent
  /** The learner's speech_rate setting. */
  rate: number
  slow: boolean
  /** Waits `ms` (default: setTimeout). Injected by tests. */
  wait?: (ms: number) => Promise<void>
  /** Called with 'playing' before the first utterance and 'ended' when the whole script is done. */
  onState?: (state: 'playing' | 'ended' | 'error') => void
}

export interface SpellPlayback {
  /** Resolves once with how the playback ended; never rejects. */
  done: Promise<PlayOutcome>
  cancel(): void
}

const defaultWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export const slowRate = (rate: number): number => clampRate(rate * SLOW_RATE_FACTOR)
export const scaledPause = (ms: number, slow: boolean): number => Math.round(Math.max(0, ms) * (slow ? SLOW_PAUSE_FACTOR : 1))

/** The transcript shown by "Show transcript": the spoken texts in order. */
export const transcriptOf = (utterances: readonly SpellUtterance[]): string => utterances.map((u) => u.text).join(' · ')

/**
 * Utterances separated by less than this are spoken as ONE phrase ("T, H, O, M, S, O, N"). Every SpeechSynthesis
 * utterance has its own start-up latency (often 150-400 ms, more with online voices), which made the fast levels 4-5
 * (260-380 ms gaps) sound slow. A comma keeps a natural short pause inside a single utterance.
 */
export const MERGE_BELOW_MS = 400

export function mergeFastRuns(utterances: readonly SpellUtterance[]): SpellUtterance[] {
  const out: SpellUtterance[] = []
  for (const u of utterances) {
    const prev = out[out.length - 1]
    if (prev && prev.pause_ms < MERGE_BELOW_MS) {
      out[out.length - 1] = { text: `${prev.text}, ${u.text}`, pause_ms: u.pause_ms }
    } else {
      out.push({ ...u })
    }
  }
  return out
}

export function playUtterances(source: SpeechSource, rawUtterances: readonly SpellUtterance[], opts: SpellPlayOptions): SpellPlayback {
  // Slow playback keeps one letter per utterance with the long pauses; only normal speed merges fast runs.
  const utterances = opts.slow ? rawUtterances : mergeFastRuns(rawUtterances)
  const wait = opts.wait ?? defaultWait
  let cancelled = false
  let release: (() => void) | null = null

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      release = resolve
      void wait(ms).then(resolve)
    })
  const speak = (text: string) =>
    new Promise<SpeechState>((resolve) => {
      release = () => resolve('idle')
      source.play({ text, accent: opts.accent, rate: opts.slow ? slowRate(opts.rate) : clampRate(opts.rate) }, (state) => {
        // 'playing' is only progress; the utterance is over on 'ended' or 'error'.
        if (state === 'ended' || state === 'error') resolve(state)
      })
    })

  const run = async (): Promise<PlayOutcome> => {
    if (!source.supported()) {
      opts.onState?.('error')
      return 'error'
    }
    opts.onState?.('playing')
    for (let i = 0; i < utterances.length; i++) {
      if (cancelled) return 'cancelled'
      const end = await speak(utterances[i].text)
      if (cancelled) return 'cancelled'
      if (end === 'error') {
        opts.onState?.('error')
        return 'error'
      }
      if (i < utterances.length - 1) {
        await sleep(scaledPause(utterances[i].pause_ms, opts.slow))
      }
    }
    if (cancelled) return 'cancelled'
    opts.onState?.('ended')
    return 'done'
  }

  return {
    done: run(),
    cancel() {
      if (cancelled) return
      cancelled = true
      source.stop()
      release?.()
    },
  }
}
