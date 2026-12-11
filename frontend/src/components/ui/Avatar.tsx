import type { AvatarEmoji, AvatarPreset } from '../../api'
import { cx } from './cx'
import { Emoji } from './Emoji'
import { AVATAR_EMOJI } from './emojiAssets'
import { AVATAR_PRESET_ASSETS } from './avatarAssets'
import './account.css'

/** Up to two uppercase initials from the first and last word of a name. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

export interface AvatarProps {
  name: string
  /** The user's chosen avatar; initials are shown when it is missing or unknown. */
  emoji?: AvatarEmoji | null
  avatarId?: AvatarPreset | null
  imageUrl?: string | null
  size?: 24 | 32 | 40 | 48 | 64 | 88
  className?: string
}

/** Decorative: the accessible name lives on the parent control. */
export function Avatar({ name, emoji, avatarId, imageUrl, size = 32, className }: AvatarProps) {
  const emojiName = emoji ? AVATAR_EMOJI[emoji] : undefined
  const portrait = avatarId ? AVATAR_PRESET_ASSETS[avatarId] : undefined
  return (
    <span
      className={cx('avatar', className)}
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" width={size} height={size} crossOrigin="use-credentials" />
      ) : portrait ? (
        <img src={portrait} alt="" width={size} height={size} />
      ) : emojiName ? (
        <Emoji name={emojiName} size={Math.round(size * 0.6)} />
      ) : (
        initials(name)
      )}
    </span>
  )
}
