import type { MouseEvent } from 'react'
import { settingString } from '../../api'
import { Button } from '../../components/ui/Button'
import { useSiteInfo } from '../../layouts/siteInfo'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { BandScaleArt } from './BandScaleArt'
import './home.css'

const FALLBACK_HEADLINE = 'IELTS mock tests and practice'
const FALLBACK_SUB = 'Choose a package by number of tests or by time, and practice when it suits you.'

/** Faint ruler line art behind the hero text (decorative, 8% opacity). */
function RulerBackdrop() {
  return (
    <svg className="hero2__ruler" viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {Array.from({ length: 61 }, (_, i) => (
        <line key={i} x1={i * 20} x2={i * 20} y1="0" y2={i % 2 === 0 ? 28 : 16} />
      ))}
    </svg>
  )
}

export function HomeHero() {
  const { settings } = useSiteInfo()
  const reduced = useReducedMotion()
  const title = settingString(settings, 'hero_title') ?? settingString(settings, 'site_name') ?? FALLBACK_HEADLINE
  const sub = settingString(settings, 'hero_subtitle') ?? settingString(settings, 'site_tagline') ?? FALLBACK_SUB

  const learnMore = (e: MouseEvent) => {
    const target = document.getElementById('benefits-heading')
    if (!target) return
    e.preventDefault()
    target.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    target.focus({ preventScroll: true })
  }

  return (
    <section id="top" className="hero2" aria-labelledby="hero-title">
      <RulerBackdrop />
      <div className="hero2__inner">
        <div className="hero2__text">
          <p className="section__overline">IELTS mock tests and practice</p>
          <h1 id="hero-title" className="hero2__title">
            {title}
          </h1>
          <p className="hero2__sub">{sub}</p>
          <div className="hero2__cta">
            <Button size="lg" to="/packages">
              Explore packages
            </Button>
            <Button size="lg" variant="secondary" href="#benefits" onClick={learnMore}>
              Learn more
            </Button>
          </div>
        </div>
        <BandScaleArt className="hero2__art" />
      </div>
    </section>
  )
}
