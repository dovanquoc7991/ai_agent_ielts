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
import { useSiteInfo } from '../layouts/siteInfo'
import { useDocumentTitle } from './useDocumentTitle'
import './pages.css'

export default function HomePage() {
  const { tagline } = useSiteInfo()
  // S2-4 replaces this with the Seo component; for now: "{tagline} | {site}" or the site name.
  useDocumentTitle(tagline)
  return (
    <PageTransition>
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
