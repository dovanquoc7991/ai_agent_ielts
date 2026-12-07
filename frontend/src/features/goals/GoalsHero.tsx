import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'

/**
 * Tinted header band of the goals dialog: a small label, the question and a reassuring line, with a decorative
 * illustration (bullseye, sparkles, trophy) on the right. The dialog's own title and description carry the accessible
 * name, so the visible copies here are hidden from assistive technology.
 */
export function GoalsHero() {
  const { t } = useT()
  return (
    <div className="goals-hero">
      <div className="goals-hero__text" aria-hidden="true">
        <span className="goals-hero__label">{t('goals.label')}</span>
        <p className="goals-hero__title">{t('goals.title')}</p>
        <p className="goals-hero__subtitle">{t('goals.subtitle')}</p>
      </div>
      <div className="goals-hero__art" aria-hidden="true">
        <Emoji name="bullseye" size={72} className="goals-hero__target" />
        <Emoji name="sparkles" size={22} className="goals-hero__spark goals-hero__spark--a" />
        <Emoji name="sparkles" size={16} className="goals-hero__spark goals-hero__spark--b" />
        <Emoji name="trophy" size={28} className="goals-hero__trophy" />
      </div>
    </div>
  )
}
