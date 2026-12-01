import { EMOJI, type EmojiName } from './emojiAssets'
import { cx } from './cx'

export interface EmojiProps {
  name: EmojiName
  /** Width and height in px. */
  size?: number
  /** Accessible name. Omit when the emoji is decorative (next to a text label): it is then hidden. */
  label?: string
  className?: string
}

/** A colourful Fluent Emoji Flat icon (see src/assets/fluent-emoji/README.md). */
export function Emoji({ name, size = 24, label, className }: EmojiProps) {
  return (
    <img
      src={EMOJI[name]}
      width={size}
      height={size}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      decoding="async"
      loading="lazy"
      draggable={false}
      className={cx('emoji', className)}
    />
  )
}
