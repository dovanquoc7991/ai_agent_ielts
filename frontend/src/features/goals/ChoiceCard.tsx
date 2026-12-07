import type { EmojiName } from '../../components/ui/emojiAssets'
import { Emoji } from '../../components/ui/Emoji'
import { cx } from '../../components/ui/cx'

/** A toggle card (aria-pressed): an emoji, a name and a detail line. Used inside a labelled role="group". */
export function ChoiceCard({ emoji, name, detail, selected, onSelect }: { emoji: EmojiName; name: string; detail: string; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" className={cx('goals-card', selected && 'is-selected')} aria-pressed={selected} onClick={onSelect}>
      <Emoji name={emoji} size={28} />
      <span className="goals-card__name">{name}</span>
      <span className="goals-card__detail">{detail}</span>
    </button>
  )
}
