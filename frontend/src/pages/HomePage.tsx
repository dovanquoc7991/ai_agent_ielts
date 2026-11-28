import { PageTransition } from '../components/motion/PageTransition'
import { FaqSection } from '../features/faq/FaqSection'
import { HomeHero } from '../features/home/HomeHero'
import {
  Benefits,
  FeaturedPackages,
  FinalCta,
  GlanceStrip,
  HowItWorks,
  WhyChooseUs,
} from '../features/home/HomeSections'
import { settingString } from '../api'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, organizationLd, websiteLd } from '../seo'
import './pages.css'

export default function HomePage() {
  const { siteName, tagline, settings } = useSiteInfo()
  const title = settingString(settings, 'seo_title') ?? (tagline ? `${siteName}: ${tagline}` : siteName)
  const description =
    settingString(settings, 'seo_description') ??
    tagline ??
    'Compare IELTS mock test and practice packages by tests, time or both.'
  return (
    <PageTransition>
      <Seo
        absoluteTitle={title}
        description={description}
        jsonLd={[organizationLd(siteName, settings), websiteLd(siteName)]}
      />
      <HomeHero />
      <GlanceStrip />
      <Benefits />
      <FeaturedPackages />
      <HowItWorks />
      <WhyChooseUs />
      <FaqSection scope="home" variant="home" />
      <FinalCta />
    </PageTransition>
  )
}
