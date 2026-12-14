import { GreetingHero } from '../../features/dashboard/GreetingHero'
import { LibraryBlock } from '../../features/dashboard/LibraryBlock'
import { MistakesCard } from '../../features/dashboard/MistakesCard'
import { RecentResultsBlock } from '../../features/dashboard/ResultBlocks'
import { SkillsCard } from '../../features/dashboard/SkillsCard'
import { TodayPlanCard } from '../../features/dashboard/TodayPlanCard'
import { VocabularyBlock } from '../../features/dashboard/StudyBlocks'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import '../../features/dashboard/dashboard-home.css'

/** Customer dashboard home. */
export default function OverviewPage() {
  const { t } = useT()
  return (
    <div className="dh">
      <Seo title={t('dashboardHome.seoTitle')} noindex canonicalPath={false} />
      <div className="dh__stack">
        <GreetingHero />
        <TodayPlanCard />
        <MistakesCard />
        <div className="dh__row dh__row--skills-results">
          <SkillsCard />
          <RecentResultsBlock />
        </div>
        <LibraryBlock />
        <VocabularyBlock />
      </div>
    </div>
  )
}
