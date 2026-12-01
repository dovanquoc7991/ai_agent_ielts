export {
  AVATAR_EMOJIS,
  AVATAR_PRESETS,
  CURRENT_LEVELS,
  GENDERS,
  STUDY_PURPOSES,
  type AvatarEmoji,
  type AvatarPreset,
  type CurrentLevel,
  type Gender,
  type StudyPurpose,
} from '../../api'
export { AVATAR_EMOJI } from '../../components/ui/emojiAssets'

/** Target bands 4.0-9.0 in 0.5 steps, as form values ("6.5"). */
export const BANDS: readonly string[] = Array.from({ length: 11 }, (_, i) => (4 + i * 0.5).toFixed(1))

/** "7" or 7.0 from the API -> "7.0" (the form value and display text). */
export function formatBand(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) : ''
}
