// Guest home page: six panels, matching the guest header links (features/home/sections.ts).
import { PageTransition } from '../components/motion/PageTransition'
import { FaqSection } from '../features/faq/FaqSection'
import { CommitmentsPanel } from '../features/home/CommitmentsPanel'
import { ContactCta } from '../features/home/ContactCta'
import { HeroSlider } from '../features/home/HeroSlider'
import { ShowcasePanel } from '../features/home/ShowcasePanel'
import { useHashScroll } from '../features/home/useHashScroll'
import { settingString } from '../api'
import { useT } from '../i18n/i18nContext'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, organizationLd, websiteLd } from '../seo'
import './pages.css'

export default function OverviewPage() {
  const { siteName, tagline, settings } = useSiteInfo()
  const { t } = useT()
  useHashScroll()
  const title = settingString(settings, 'seo_title') ?? (tagline ? `${siteName}: ${tagline}` : siteName)
  const description =
    settingString(settings, 'seo_description') ??
    tagline ??
    t('home.seoDescription')
  return (
    <PageTransition>
      <Seo
        absoluteTitle={title}
        description={description}
        jsonLd={[organizationLd(siteName, settings), websiteLd(siteName)]}
      />
      <HeroSlider />
      <ShowcasePanel name="library" />
      <ShowcasePanel name="practice" />
      <CommitmentsPanel />
      <FaqSection scope="home" variant="home" />
      <ContactCta />
    </PageTransition>
  )
}
