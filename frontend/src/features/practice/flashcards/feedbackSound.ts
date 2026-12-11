import { useCallback, useState } from 'react'

export type FeedbackSound = 'correct' | 'wrong' | 'done'

const STORAGE_KEY = 'flashcards.sound'

interface Note {
  from: number
  to?: number
  at: number
  length: number
  type: OscillatorType
  /** Loudness of this note (default 0.2). */
  peak?: number
}

/**
 * Short synthesized jingles (no audio files), all kept in a major key so even a miss sounds friendly:
 * "correct" is a sparkling C-major arpeggio, "wrong" a soft, playful two-note "boing-bop", "done" a small fanfare.
 */
const NOTES: Record<FeedbackSound, Note[]> = {
  correct: [
    { from: 783.99, at: 0, length: 0.1, type: 'triangle' },
    { from: 1046.5, at: 0.08, length: 0.1, type: 'triangle' },
    { from: 1318.51, at: 0.16, length: 0.1, type: 'triangle' },
    { from: 1567.98, at: 0.24, length: 0.3, type: 'triangle' },
    { from: 3135.96, at: 0.24, length: 0.3, type: 'sine', peak: 0.05 },
  ],
  wrong: [
    { from: 392, to: 330, at: 0, length: 0.16, type: 'triangle', peak: 0.16 },
    { from: 330, to: 262, at: 0.14, length: 0.26, type: 'triangle', peak: 0.16 },
  ],
  done: [
    { from: 523.25, at: 0, length: 0.12, type: 'triangle' },
    { from: 659.25, at: 0.1, length: 0.12, type: 'triangle' },
    { from: 783.99, at: 0.2, length: 0.12, type: 'triangle' },
    { from: 1046.5, at: 0.3, length: 0.12, type: 'triangle' },
    { from: 783.99, at: 0.42, length: 0.1, type: 'triangle' },
    { from: 1046.5, at: 0.5, length: 0.45, type: 'triangle' },
    { from: 1318.51, at: 0.5, length: 0.45, type: 'sine', peak: 0.1 },
  ],
}

let context: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  context ??= new Ctor()
  return context
}

/** Creates and wakes the audio context; call it inside a click so a sound that plays later (after a server reply) is allowed. */
export function primeFeedbackSound(): void {
  void audioContext()?.resume().catch(() => undefined)
}

/** Plays one jingle; silent when the browser has no Web Audio or blocks it before a user gesture. */
export function playFeedbackSound(sound: FeedbackSound): void {
  const ctx = audioContext()
  if (!ctx) return
  void ctx.resume().catch(() => undefined)
  const start = ctx.currentTime
  for (const note of NOTES[sound]) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = note.type
    osc.frequency.setValueAtTime(note.from, start + note.at)
    if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, start + note.at + note.length)
    gain.gain.setValueAtTime(0.0001, start + note.at)
    gain.gain.exponentialRampToValueAtTime(note.peak ?? 0.2, start + note.at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + note.at + note.length)
    osc.connect(gain).connect(ctx.destination)
    osc.start(start + note.at)
    osc.stop(start + note.at + note.length + 0.02)
  }
}

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

/** The learner's on/off choice for the feedback sounds, remembered in this browser (on by default). */
export function useFeedbackSound() {
  const [enabled, setEnabled] = useState(readPreference)
  const toggle = useCallback(() => {
    setEnabled((on) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, on ? 'off' : 'on')
      } catch {
        // A blocked store only means the choice is not remembered.
      }
      return !on
    })
  }, [])
  const play = useCallback((sound: FeedbackSound) => {
    if (enabled) playFeedbackSound(sound)
  }, [enabled])
  const prime = useCallback(() => {
    if (enabled) primeFeedbackSound()
  }, [enabled])
  return { enabled, toggle, play, prime }
}
