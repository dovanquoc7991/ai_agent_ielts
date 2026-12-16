import { useT } from '../../i18n/i18nContext'

/** Centred panel title with its highlighted words, and a short subtitle. */
export function PanelHeading({ id, name }: { id: string; name: 'library' | 'practice' | 'commitments' | 'faq' }) {
  const { t } = useT()
  return (
    <div className="panel__head">
      <h2 id={id} tabIndex={-1} className="section__title panel__title">
        {t(`home.${name}.titleBefore`)}
        <span className="section__hl">{t(`home.${name}.titleHighlight`)}</span>
        {t(`home.${name}.titleAfter`)}
      </h2>
      <p className="section__tagline">{t(`home.${name}.sub`)}</p>
    </div>
  )
}
