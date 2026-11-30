// Temporary overview page for guests; to be redesigned when Phase 2+ learning features ship (see docs/product/FEATURE_CATALOG.md).
import { PageTransition } from '../components/motion/PageTransition'
import { FaqSection } from '../features/faq/FaqSection'
import { AiFeedback } from '../features/home/AiFeedback'
import { HeroSlider } from '../features/home/HeroSlider'
import { LatestTests } from '../features/home/LatestTests'
import { ContactCta } from '../features/home/ContactCta'
import { HowItWorks } from '../features/home/HomeSections'
import { PlayLearn } from '../features/home/PlayLearn'
import { settingString } from '../api'
import { useT } from '../i18n/i18nContext'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, organizationLd, websiteLd } from '../seo'
import './pages.css'

export default function OverviewPage() {
  const { siteName, tagline, settings } = useSiteInfo()
  const { t } = useT()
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
      <HowItWorks />
      <LatestTests />
      <PlayLearn />
      <AiFeedback />
      <FaqSection scope="home" variant="home" />
      <ContactCta />
    </PageTransition>
  )
}
