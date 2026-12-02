import { ArrowUpRight } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import './helpRail.css'

const LINKS = [
  {
    to: '/dashboard/library',
    emoji: 'open-book',
    title: 'helpPage.rail.practiceTitle',
    description: 'helpPage.rail.practiceDescription',
  },
  {
    to: '/dashboard/progress',
    emoji: 'bar-chart',
    title: 'helpPage.rail.progressTitle',
    description: 'helpPage.rail.progressDescription',
  },
  {
    to: '/dashboard/packages',
    emoji: 'package',
    title: 'helpPage.rail.packagesTitle',
    description: 'helpPage.rail.packagesDescription',
  },
] as const

export function HelpRail() {
  const { t } = useT()

  return (
    <section className="help-rail" aria-labelledby="help-rail-title">
      <h2 id="help-rail-title">{t('helpPage.rail.title')}</h2>
      <div className="help-rail__cards">
        {LINKS.map(({ to, emoji, title, description }) => (
          <Card
            as="article"
            to={to}
            variant="interactive"
            padding="md"
            className="help-rail__card"
            key={to}
          >
            <div className="help-rail__card-top">
              <span className="help-rail__icon" aria-hidden="true">
                <Emoji name={emoji} size={28} />
              </span>
              <ArrowUpRight className="help-rail__arrow" size={16} aria-hidden="true" />
            </div>
            <h3>{t(title)}</h3>
            <p>{t(description)}</p>
          </Card>
        ))}
      </div>
    </section>
  )
}
