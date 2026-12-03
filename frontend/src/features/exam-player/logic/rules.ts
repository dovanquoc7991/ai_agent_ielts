import type { MessageKey } from '../../../i18n/types'
import type { PlayerFlags } from './config'

/** Dictionary keys of the rules shown before a start and in the help dialog, derived from the flags only. */
export function ruleKeys(flags: PlayerFlags, timed: boolean, hasAudio = true): MessageKey[] {
  const rules: MessageKey[] = [timed ? 'exam.rules.timed' : 'exam.rules.untimed']
  if (hasAudio) {
    rules.push(flags.audio.replayAllowed ? 'exam.rules.audioReplay' : 'exam.rules.audioOnce')
    rules.push(flags.audio.pauseAllowed ? 'exam.rules.audioPause' : 'exam.rules.audioNoPause')
  }
  rules.push(flags.navigation.allowPrevious ? 'exam.rules.freeNavigation' : 'exam.rules.forwardOnly')
  if (flags.review.allowFlag) rules.push('exam.rules.flagging')
  rules.push(flags.feedback.mode === 'none' ? 'exam.rules.feedbackNone' : 'exam.rules.feedbackAfter')
  rules.push('exam.rules.autosave')
  return rules
}

/** The sentence of the audio start screen: what the candidate may and may not do with the recording. */
export function gateKey(audio: PlayerFlags['audio']): MessageKey {
  if (audio.pauseAllowed) return audio.replayAllowed ? 'exam.gate.free' : 'exam.gate.pauseOnly'
  return audio.replayAllowed ? 'exam.gate.replayOnly' : 'exam.gate.once'
}

/** Whole minutes of a limit in seconds (at least 1). */
export const minutesOf = (seconds: number) => Math.max(1, Math.round(seconds / 60))
