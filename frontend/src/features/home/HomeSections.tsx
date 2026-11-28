import type { ReactNode } from 'react'
import { CalendarClock, Layers, ListChecks, Tag, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { usePackages } from '../../api'
import { Section, SectionHeading } from '../../components/layout/Section'
import { Counter } from '../../components/motion/Counter'
import { Reveal } from '../../components/motion/Reveal'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PackageCard } from '../../components/ui/PackageCard'
import { Skeleton, SkeletonRegion } from '../../components/ui/Skeleton'
import { useBreakpoint } from '../../components/ui/useMediaQuery'
import { QueryError } from '../../pages/QueryError'
import { useAuthState } from '../../router/authState'
import { FEATURES } from '../constants'
import './home.css'

/* ---------- At a glance (real data only) ---------- */

/** Shows meta.total of active packages. Omitted entirely when the request fails or the total is 0. */
export function GlanceStrip() {
  const query = usePackages({ per_page: 1 })
  const total = query.data?.meta?.total
  if (!query.isSuccess || typeof total !== 'number' || total <= 0) return null
  return (
    <section className="glance" aria-label="At a glance">
      <dl className="glance__item">
        <dt>Active packages</dt>
        <dd>
          <Counter value={total} />
        </dd>
      </dl>
    </section>
  )
}

/* ---------- Benefits ---------- */

const BENEFITS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: ListChecks,
    title: 'Mock tests and practice in one place',
    text: 'Packages give you access to IELTS-style mock tests and practice, grouped by what you need.',
  },
  {
    icon: Layers,
    title: 'Choose by tests or by time',
    text: 'Pick a set number of tests, a monthly or yearly plan, or a mix of both.',
  },
  {
    icon: Tag,
    title: 'Clear pricing',
    text: 'Each package shows its price, any discount, and exactly what is included.',
  },
  {
    icon: CalendarClock,
    title: 'Access that fits your schedule',
    text: 'Packages without a time limit stay available until you use them. Plans run for the period shown.',
  },
]

export function Benefits() {
  return (
    <Section id="benefits" labelledBy="benefits-heading">
      <SectionHeading
        id="benefits-heading"
        overline="Benefits"
        title="What you get"
        intro="Everything is sold as simple access, so you always know what you are buying."
      />
      <ul className="grid grid--4">
        {BENEFITS.map((b, i) => (
          <Reveal as="li" key={b.title} index={i}>
            <Card className="benefit">
              <span className="benefit__icon" aria-hidden="true">
                <b.icon size={24} />
              </span>
              <h3 className="benefit__title">{b.title}</h3>
              <p className="benefit__text">{b.text}</p>
            </Card>
          </Reveal>
        ))}
      </ul>
    </Section>
  )
}

/* ---------- Featured packages ---------- */

export function FeaturedPackages() {
  const query = usePackages({ featured: true, per_page: 3, sort: 'display_order' })
  const bp = useBreakpoint()
  const items = query.data?.data ?? []
  const settled = !query.isPending
  // No featured packages: omit the whole section (no heading, no message).
  if (settled && !query.isError && items.length === 0) return null

  let body: ReactNode
  if (query.isError) {
    body = <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
  } else {
    body = (
      <SkeletonRegion
        loading={query.isPending}
        label="Loading featured packages"
        skeleton={
          <div className="grid grid--3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} variant="card" />
            ))}
          </div>
        }
      >
        <ul className="grid grid--3" aria-label="Featured packages">
          {items.map((pkg, i) => (
            <Reveal as="li" key={pkg.id} index={i}>
              <PackageCard
                pkg={pkg}
                purchaseEnabled={FEATURES.cartEnabled}
                density={bp === 'mobile' ? 'compact' : 'comfortable'}
              />
            </Reveal>
          ))}
        </ul>
        {items.length > 0 && (
          <div className="section__more">
            <Button variant="secondary" to="/packages">
              View all packages
            </Button>
          </div>
        )}
      </SkeletonRegion>
    )
  }
  return (
    <Section id="featured" tone="subtle" labelledBy="featured-heading">
      <SectionHeading id="featured-heading" overline="Packages" title="Featured packages" />
      {body}
    </Section>
  )
}

/* ---------- How it works ---------- */

const STEPS = [
  { title: 'Create an account', text: 'Register with your email so your purchases stay in one place.' },
  { title: 'Select a package', text: 'Compare packages and choose the one that fits how you practice.' },
  { title: 'Pay', text: 'Check out and pay. Your order shows its payment status at every step.' },
  { title: 'Access', text: 'Once payment is confirmed, your package is activated on your account.' },
]

export function HowItWorks() {
  return (
    <Section id="how-it-works" labelledBy="how-heading">
      <SectionHeading id="how-heading" overline="Four steps" title="How it works" />
      <Reveal className="steps-wrap">
        <svg className="steps__line" viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <line x1="12.5" x2="87.5" y1="1" y2="1" pathLength="1" />
        </svg>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="step">
              <span className="step__num">{i + 1}</span>
              <h3 className="step__title">{s.title}</h3>
              <p className="step__text">{s.text}</p>
            </li>
          ))}
        </ol>
      </Reveal>
    </Section>
  )
}

/* ---------- Why choose us ---------- */

export function WhyChooseUs() {
  const points: Array<{ title: string; text: ReactNode }> = [
    { title: 'Transparent pricing', text: 'Original price, discount and final price are shown on every package.' },
    {
      title: 'Flexible package types',
      text: 'Quantity, monthly, yearly and hybrid packages are all available, as listed in the catalog.',
    },
    ...(FEATURES.accountArea
      ? [
          {
            title: 'Your purchases in one place',
            text: 'Orders, payments and active packages are kept together in your account.',
          },
        ]
      : []),
    {
      title: 'Support when you need it',
      text: (
        <>
          Questions about a package or an order? <Link to="/contact">Contact us</Link>.
        </>
      ),
    },
  ]
  return (
    <Section id="why" tone="subtle" labelledBy="why-heading">
      <div className="why">
        <div className="why__head">
          <SectionHeading id="why-heading" overline="Why choose us" title="Why choose us" />
          <p className="why__lead">
            We sell access to IELTS-style mock tests and practice. We keep the buying process simple and the details
            visible.
          </p>
        </div>
        <ul className="why__grid">
          {points.map((p, i) => (
            <Reveal as="li" key={p.title} index={i}>
              <Card className="why__card">
                <h3 className="benefit__title">{p.title}</h3>
                <p className="benefit__text">{p.text}</p>
              </Card>
            </Reveal>
          ))}
        </ul>
      </div>
    </Section>
  )
}

/* ---------- Final CTA ---------- */

export function FinalCta() {
  const auth = useAuthState()
  return (
    <section id="get-started" className="cta-wrap" aria-labelledby="cta-heading">
      <div className="section__inner">
        <div className="cta-band">
          <h2 id="cta-heading" className="cta-band__title">
            Find the package that fits your practice
          </h2>
          <p className="cta-band__sub">Compare quantity, monthly, yearly and hybrid packages side by side.</p>
          <div className="cta-band__actions">
            <Button size="lg" className="btn--on-aurora" to="/packages">
              Explore packages
            </Button>
            {auth.status !== 'authenticated' && (
              <Button size="lg" variant="ghost" className="btn--ghost-aurora" to="/register">
                Create account
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
