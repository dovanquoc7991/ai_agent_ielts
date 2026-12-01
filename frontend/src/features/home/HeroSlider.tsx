import {
  useLayoutEffect,
  useRef,
  type ComponentType,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { settingString } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { useAuthHref } from '../auth/authDialogUrl'
import type { MessageKey } from '../../i18n/types'
import { useSiteInfo } from '../../layouts/siteInfo'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { HERO_AUTOPLAY_MS, HERO_SLIDES, type HeroSlideAction, type HeroSlideId } from './heroSlides'
import { EssayFeedbackArt } from './slideArt/EssayFeedbackArt'
import { FlashcardsArt } from './slideArt/FlashcardsArt'
import { GamePracticeArt } from './slideArt/GamePracticeArt'
import { TestSheetArt } from './slideArt/TestSheetArt'
import { useCarousel } from './useCarousel'
import './hero-slider.css'

const ART: Record<HeroSlideId, ComponentType> = {
  intro: TestSheetArt,
  aiFeedback: EssayFeedbackArt,
  flashcards: FlashcardsArt,
  games: GamePracticeArt,
}

type CopyId = Exclude<HeroSlideId, 'intro'>
const copyKey = (id: CopyId, part: 'overline' | 'title' | 'sub') => `home.slides.${id}.${part}` as MessageKey

const SWIPE_PX = 50
/** Horizontal movement after which a press counts as a drag and the track captures the pointer. */
const DRAG_SLOP_PX = 10
/** Focus this soon after a press inside the slider came from the pointer, not the keyboard. */
const POINTER_FOCUS_MS = 1000

/** Shared decorative background: flowing curves, corner dot grids, a thin ring and ruler ticks. */
function SliderBackdrop() {
  const dots = (x0: number, y0: number) =>
    Array.from({ length: 30 }, (_, i) => <circle key={i} cx={x0 + (i % 6) * 18} cy={y0 + Math.floor(i / 6) * 18} r="2" />)
  return (
    <svg className="hslider__bg" viewBox="0 0 1200 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g className="hslider__bg-drift">
        <path className="hslider__curve" d="M-40 420C180 300 360 520 600 400S980 220 1240 330" />
        <path className="hslider__curve" d="M-40 470C220 360 420 560 660 450S1000 280 1240 390" />
        <circle className="hslider__ring" cx="980" cy="120" r="260" />
      </g>
      <g className="hslider__bg-dots">
        {dots(40, 36)}
        {dots(1060, 440)}
      </g>
      <g className="hslider__ticks">
        {Array.from({ length: 61 }, (_, i) => (
          <line key={i} x1={i * 20} x2={i * 20} y1="560" y2={i % 2 === 0 ? 532 : 544} />
        ))}
      </g>
    </svg>
  )
}

export function HeroSlider() {
  const { settings } = useSiteInfo()
  const { t } = useT()
  const authHref = useAuthHref()
  const reduced = useReducedMotion()
  const total = HERO_SLIDES.length
  const c = useCarousel({ count: total, interval: HERO_AUTOPLAY_MS })
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null)
  // Set after a drag that changed the slide, so the click that follows it does not activate a link.
  const swiped = useRef(false)
  const slideRefs = useRef<(HTMLDivElement | null)[]>([])
  const trackRef = useRef<HTMLDivElement>(null)
  const lastPress = useRef(-Infinity)

  // Hidden slides are inert. If focus was inside the slide that just became hidden (for example on a CTA
  // when an arrow key was pressed), move it to the new active slide instead of letting it drop to <body>.
  // A layout effect runs before the browser applies the inert focus fix-up, so `focused` stays true.
  useLayoutEffect(() => {
    const el = document.activeElement
    const activeSlide = slideRefs.current[c.index]
    if (!el || !activeSlide || !trackRef.current?.contains(el) || activeSlide.contains(el)) return
    activeSlide.focus({ preventScroll: true })
  }, [c.index])

  // Admin-entered settings are content and are shown as entered; only the fallbacks are translated.
  const introTitle =
    settingString(settings, 'hero_title') ?? settingString(settings, 'site_name') ?? t('home.hero.fallbackTitle')
  const introSub =
    settingString(settings, 'hero_subtitle') ?? settingString(settings, 'site_tagline') ?? t('home.hero.fallbackSub')

  const titleOf = (id: HeroSlideId) => (id === 'intro' ? introTitle : t(copyKey(id, 'title')))

  const scrollTo = (e: MouseEvent, targetId: string) => {
    const target = document.getElementById(targetId)
    if (!target) return
    e.preventDefault()
    target.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    target.focus({ preventScroll: true })
  }

  const renderAction = (a: HeroSlideAction, i: number) => {
    const variant = i === 0 ? 'primary' : 'secondary'
    const label = t(a.label)
    if (a.scrollTo) {
      const id = a.scrollTo
      return (
        <Button key={a.label} size="lg" variant={variant} href={a.to} onClick={(e) => scrollTo(e, id)}>
          {label}
        </Button>
      )
    }
    if (a.auth) {
      return (
        <Button key={a.label} size="lg" variant={variant} to={authHref(a.auth)} preventScrollReset>
          {label}
        </Button>
      )
    }
    return (
      <Button key={a.label} size="lg" variant={variant} to={a.to}>
        {label}
      </Button>
    )
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    // Leave modified arrows (text selection, browser/OS shortcuts) alone.
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    if (e.key === 'ArrowLeft') c.prev()
    else c.next()
  }
  // Keyboard focus inside pauses rotation. Focus that follows a click or tap (an arrow, a dot) does not:
  // manual navigation restarts the timer, and a focused arrow would otherwise hold it indefinitely.
  const onFocus = () => c.setFocused(Date.now() - lastPress.current > POINTER_FOCUS_MS)
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) c.setFocused(false)
  }
  const onPointerDown = (e: PointerEvent) => {
    swiped.current = false
    swipe.current = e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
  }
  // Capture only once the press turns into a horizontal drag: capturing on pointerdown would retarget
  // the click of a plain tap on a CTA to the track, and the link would not follow.
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = swipe.current
    if (!start || start.id !== e.pointerId || e.currentTarget.hasPointerCapture?.(e.pointerId)) return
    if (Math.abs(e.clientX - start.x) > DRAG_SLOP_PX) e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start || start.id !== e.pointerId) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return
    swiped.current = true
    if (dx < 0) c.next()
    else c.prev()
  }
  const cancelSwipe = (e: PointerEvent) => {
    // lostpointercapture bubbles; only the track's own capture (or a cancel) ends the gesture.
    if (e.type === 'lostpointercapture' && e.target !== e.currentTarget) return
    swipe.current = null
  }
  const onClickCapture = (e: MouseEvent) => {
    if (!swiped.current) return
    swiped.current = false
    e.preventDefault()
    e.stopPropagation()
  }

  const current = HERO_SLIDES[c.index]

  return (
    <section
      id="top"
      className="hslider"
      aria-roledescription={t('home.slides.roleCarousel')}
      aria-label={t('home.slides.label')}
      data-moved={c.moved ? 'true' : undefined}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      // Touch and pen also fire pointerenter but no reliable leave, so only a mouse pauses on hover.
      onPointerEnter={(e) => e.pointerType === 'mouse' && c.setHovered(true)}
      onPointerLeave={() => c.setHovered(false)}
      // Any press inside: the focus it causes is pointer focus (see onFocus). A touch or pen press (a tap
      // or the start of a swipe) stops automatic rotation for the rest of the visit: touch has no hover
      // to pause it, so a reader who touches the slider keeps the slide they are on.
      onPointerDownCapture={(e) => {
        lastPress.current = Date.now()
        if (e.pointerType !== 'mouse') c.stop()
      }}
    >
      <SliderBackdrop />
      <div className="hslider__viewport">
        <div
          ref={trackRef}
          className="hslider__track"
          style={{ transform: `translateX(-${c.index * 100}%)` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={cancelSwipe}
          onLostPointerCapture={cancelSwipe}
          onClickCapture={onClickCapture}
        >
          {HERO_SLIDES.map((s, i) => {
            const active = i === c.index
            const Art = ART[s.id]
            const Heading = s.id === 'intro' ? 'h1' : 'h2'
            const headingId = s.id === 'intro' ? 'hero-title' : `hero-slide-${s.id}`
            return (
              <div
                key={s.id}
                ref={(el) => {
                  slideRefs.current[i] = el
                }}
                className="hslide"
                role="group"
                tabIndex={-1}
                aria-roledescription={t('home.slides.roleSlide')}
                aria-label={t('home.slides.position', { n: i + 1, total })}
                data-active={active ? 'true' : 'false'}
                inert={!active}
                aria-hidden={active ? undefined : true}
              >
                <div className="hslide__inner">
                  <div className="hslide__text">
                    {s.comingSoon && (
                      <Badge tone="accent" size="md" className="hslide__badge">
                        {t('home.slides.comingSoon')}
                      </Badge>
                    )}
                    <p className="hslide__overline">
                      {s.id === 'intro' ? t('home.hero.overline') : t(copyKey(s.id, 'overline'))}
                    </p>
                    <Heading id={headingId} className="hslide__title">
                      {titleOf(s.id)}
                    </Heading>
                    <p className="hslide__sub">{s.id === 'intro' ? introSub : t(copyKey(s.id, 'sub'))}</p>
                    <div className="hslide__cta">{s.actions.map(renderAction)}</div>
                  </div>
                  <div className="hslide__art">
                    <Art />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {/* Floating arrows at the slider's edges, vertically centred on the slides (hero-slider.css). */}
      <button type="button" className="hslider__arrow hslider__arrow--prev" aria-label={t('home.slides.prev')} onClick={c.prev}>
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button type="button" className="hslider__arrow hslider__arrow--next" aria-label={t('home.slides.next')} onClick={c.next}>
        <ChevronRight size={20} aria-hidden="true" />
      </button>
      <div className="hslider__controls">
        <div className="hslider__dots" role="group" aria-label={t('home.slides.dots')}>
          {HERO_SLIDES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className="hslider__dot"
              aria-label={t('home.slides.goTo', { n: i + 1 })}
              aria-current={i === c.index ? 'true' : undefined}
              onClick={() => c.goTo(i)}
            />
          ))}
        </div>
      </div>
      {/* Announces manual changes only; automatic rotation stays silent. */}
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {c.manual ? t('home.slides.status', { n: c.index + 1, total, title: titleOf(current.id) }) : ''}
      </p>
    </section>
  )
}
