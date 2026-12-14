import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import { Board } from './Board'
import { AllTimeIcon, DayIcon, WeekIcon } from './TabIcons'
import { PERIODS, usePeriod } from './usePeriod'
import './leaderboard.css'

const ICONS = { day: DayIcon, week: WeekIcon, all: AllTimeIcon }

/** `/dashboard/leaderboard`: XP boards by day, week and all time (ADR-021). */
export default function LeaderboardPage() {
  const { t } = useT()
  const [tab, setTab] = usePeriod()
  return (
    <div className="lb-page">
      <Seo title={t('leaderboard.title')} noindex canonicalPath={false} />
      <h1 className="visually-hidden">{t('leaderboard.title')}</h1>
      <Tabs
        idPrefix="lb"
        ariaLabel={t('leaderboard.tabsLabel')}
        tabs={PERIODS.map((id) => {
          const Icon = ICONS[id]
          return { id, label: t(`leaderboard.tabs.${id}`), icon: <Icon /> }
        })}
        value={tab}
        onChange={(id) => setTab(PERIODS.find((p) => p === id) ?? 'week')}
      />
      <TabPanel idPrefix="lb" id={tab}>
        <Board key={tab} period={tab} />
      </TabPanel>
    </div>
  )
}
