import { Link } from 'react-router'
import { Section } from '../../components/layout/Section'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { useAuthHref } from '../auth/authDialogUrl'
import { HOME_MEDIA } from './homeMedia'
import { MediaFrame } from './MediaFrame'
import { PanelHeading } from './PanelHeading'
import './panels.css'

/** A panel with one recording and the text beside it; `library` and `practice` sit on opposite sides. */
export function ShowcasePanel({ name }: { name: 'library' | 'practice' }) {
  const { t } = useT()
  const authHref = useAuthHref()
  const headingId = `${name}-heading`
  return (
    <Section id={name} tone={name === 'library' ? 'subtle' : 'default'} labelledBy={headingId}>
      <PanelHeading id={headingId} name={name} />
      <div className={cx('showcase', name === 'practice' && 'showcase--text-first')}>
        <div className="showcase__media">
          <MediaFrame media={HOME_MEDIA[name]} label={t(`home.${name}.media`)} />
        </div>
        <div className="showcase__text">
          <p className="showcase__lead">{t(`home.${name}.lead`)}</p>
          <p>{t(`home.${name}.text`)}</p>
          <p>{t(`home.${name}.more`)}</p>
          <Link className="showcase__more" to={authHref('register')} preventScrollReset>
            {t(`home.${name}.cta`)}
          </Link>
        </div>
      </div>
    </Section>
  )
}
