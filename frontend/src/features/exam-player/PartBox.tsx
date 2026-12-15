import { useT } from '../../i18n/i18nContext'
import type { PartView } from './logic/content'

/**
 * The beige box with the part label and the range sentence ("Listen and answer questions 1-10." / "Read the text and
 * answer questions 1-13."). The label comes from the data; the sentence is interface text and follows the UI language.
 */
export function PartBox({ part, reading = false, label, intro }: { part: PartView; reading?: boolean; label?: string; intro?: string }) {
  const { t } = useT()
  return (
    <div className="xp-partbox">
      <p className="xp-partbox__label" lang={label ? undefined : 'en'}>
        {label ?? part.label}
      </p>
      {intro ? (
        <p className="xp-partbox__intro">{intro}</p>
      ) : (
        part.first !== null && (
        <p className="xp-partbox__intro">
          {part.first === part.last
            ? t(reading ? 'exam.reading.partIntroOne' : 'exam.player.partIntroOne', { n: part.first })
            : t(reading ? 'exam.reading.partIntro' : 'exam.player.partIntro', { from: part.first, to: part.last ?? part.first })}
        </p>
        )
      )}
      {part.instruction && (
        <p className="xp-partbox__note" lang="en">
          {part.instruction}
        </p>
      )}
    </div>
  )
}
