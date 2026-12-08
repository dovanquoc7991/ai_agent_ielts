import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref, type UIEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { useT } from '../../i18n/i18nContext'
import { SafeHtml } from '../exams/SafeHtml'
import '../exams/exams.css'
import { FloatingNav } from './FloatingNav'
import { PartBox } from './PartBox'
import type { PartView } from './logic/content'
import { headingSlotId, headingSlots } from './logic/paragraphs'
import { clampRatio, defaultRatio, DIVIDER_PX, MIN_PANE_PX, ratioAfterKey, ratioBounds, SPLIT_MIN_WIDTH } from './logic/split'
import { QuestionPanel } from './QuestionPanel'
import type { ExamSession } from './useExamSession'

type Tab = 'passage' | 'questions'
const TAB_PREFIX = 'xp-read'

/** The passage of one part: "READING PASSAGE n", its title and the body through the safe HTML renderer. Memoised so typing an answer never re-renders a long text. */
const PassagePane = memo(function PassagePane({ part, slotsOn, ref }: { part: PartView; slotsOn: boolean; ref?: Ref<HTMLElement> }) {
  const { t } = useT()
  const passage = part.passage
  // An empty host above each lettered paragraph that has a heading question; the chip board of the group fills it. Only when the panes are side by side: in the tab layout the passage is hidden while answering, so the questions pane lists them.
  const slots = useMemo(() => (slotsOn ? headingSlots(part) : new Map<string, string>()), [part, slotsOn])
  const lead = useCallback((letter: string) => (slots.has(letter) ? <div id={headingSlotId(slots.get(letter) ?? '')} className="xp-headslot" /> : null), [slots])
  return (
    <section ref={ref} id="xp-passage" className="xp-pane xp-pane--passage" role="region" aria-labelledby="xp-passage-label xp-passage-title" tabIndex={0}>
      <div className="xp-reading">
        <p id="xp-passage-label" className="visually-hidden">
          {t('exam.reading.passageN', { n: part.position })}
        </p>
        <div lang="en">
          <h2 id="xp-passage-title" className="xp-reading__title">
            {passage?.title}
          </h2>
          {passage?.body && <SafeHtml html={passage.body} className="xp-passage xp-reading__body" paragraphLead={slots.size > 0 ? lead : undefined} />}
        </div>
      </div>
    </section>
  )
})

/**
 * Reading: the passage on the left and the questions on the right, each pane scrolling on its own (the page never
 * scrolls). A draggable, keyboard-operable divider sets the share. Where both panes cannot be at least 360px wide the
 * panes become two tabs (Passage / Questions) that remember their scroll position. Answers live in the session, so
 * switching panes, groups or passages never loses one.
 */
export function ReadingWorkspace({ session }: { session: ExamSession }) {
  const { t } = useT()
  const { model, current, answers, readOnly } = session
  const part = model.parts[current?.partIndex ?? 0]
  const hasPassage = Boolean(part?.passage?.body)

  const wide = useMediaQuery(`(min-width: ${SPLIT_MIN_WIDTH}px)`)
  const desktop = useMediaQuery('(min-width: 1024px)')
  const split = wide && hasPassage
  const tabbed = !wide && hasPassage

  const boxRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    setWidth(box.clientWidth || window.innerWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width || window.innerWidth))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const [chosen, setChosen] = useState<number | null>(null)
  const ratio = clampRatio(chosen ?? defaultRatio(desktop), width)
  const bounds = ratioBounds(width)
  const dragging = useRef(false)
  const dragTo = (e: PointerEvent<HTMLDivElement>) => {
    const rect = boxRef.current?.getBoundingClientRect()
    if (rect && rect.width > 0) setChosen(clampRatio(((e.clientX - rect.left) / rect.width) * 100, rect.width))
  }
  const onDividerKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = ratioAfterKey(e.key, ratio, width)
    if (next === null) return
    e.preventDefault()
    setChosen(next)
  }

  // Tabs. Moving to a question (navigator, footer, previous/next) shows the questions; the passage is one tap away.
  const [tab, setTab] = useState<Tab>('passage')
  const [seenFocus, setSeenFocus] = useState(session.focusSeq)
  if (seenFocus !== session.focusSeq) {
    setSeenFocus(session.focusSeq)
    setTab('questions')
  }

  // Scroll position per tab: a hidden pane loses its offset, so it is kept here and put back when the tab returns.
  const partKey = part?.key ?? ''
  const scroll = useRef({ part: partKey, passage: 0, questions: 0 })
  const remember = (e: UIEvent<HTMLDivElement>) => {
    const pane = e.target as HTMLElement
    const panel = pane.parentElement
    const which = panel?.dataset.tab as Tab | undefined
    if (!panel || !which || panel.hidden) return
    if (scroll.current.part !== partKey) scroll.current = { part: partKey, passage: 0, questions: 0 }
    scroll.current[which] = pane.scrollTop
  }
  useLayoutEffect(() => {
    if (!tabbed || scroll.current.part !== partKey) return
    const pane = boxRef.current?.querySelector<HTMLElement>(`[data-tab="${tab}"] > .xp-pane`)
    if (pane) pane.scrollTop = scroll.current[tab]
  }, [tab, tabbed, partKey])

  if (!part) return null

  const panel = (which: Tab) => ({
    'data-tab': which,
    className: 'xp-read__panel',
    hidden: tabbed && tab !== which,
    ...(tabbed ? { role: 'tabpanel', id: panelId(TAB_PREFIX, which), 'aria-labelledby': tabId(TAB_PREFIX, which) } : {}),
  })

  return (
    <div className="xp-workspace xp-workspace--reading">
      <div className="xp-readtop">
        <PartBox part={part} reading />
      </div>
      {tabbed && (
        <Tabs
          ariaLabel={t('exam.reading.tabsLabel')}
          idPrefix={TAB_PREFIX}
          value={tab}
          onChange={(id) => setTab(id as Tab)}
          tabs={[
            { id: 'passage', label: t('exam.reading.tabPassage') },
            { id: 'questions', label: t('exam.reading.tabQuestions') },
          ]}
        />
      )}
      <div
        ref={boxRef}
        className={cx('xp-read', split && 'xp-read--split')}
        style={split ? { gridTemplateColumns: `minmax(${MIN_PANE_PX}px, ${ratio}fr) ${DIVIDER_PX}px minmax(${MIN_PANE_PX}px, ${100 - ratio}fr)` } : undefined}
        onScrollCapture={remember}
      >
        {hasPassage && (
          <div key="passage" {...panel('passage')}>
            <PassagePane key={part.key} part={part} slotsOn={split} />
          </div>
        )}
        {split && (
          <div
            key="divider"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('exam.reading.divider')}
            aria-controls="xp-passage xp-questions"
            aria-valuenow={ratio}
            aria-valuemin={bounds.min}
            aria-valuemax={bounds.max}
            aria-valuetext={t('exam.reading.dividerValue', { n: ratio })}
            tabIndex={0}
            className="xp-divider"
            onKeyDown={onDividerKey}
            onPointerDown={(e) => {
              e.preventDefault()
              dragging.current = true
              e.currentTarget.setPointerCapture?.(e.pointerId)
            }}
            onPointerMove={(e) => dragging.current && dragTo(e)}
            onPointerUp={(e) => {
              dragging.current = false
              e.currentTarget.releasePointerCapture?.(e.pointerId)
            }}
            onPointerCancel={() => {
              dragging.current = false
            }}
          >
            <span className="xp-divider__handle" aria-hidden="true">
              <svg width="22" height="12" viewBox="0 0 22 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 6h18M6 2 2 6l4 4M16 2l4 4-4 4" />
              </svg>
            </span>
          </div>
        )}
        <div key="questions" {...panel('questions')}>
          <QuestionPanel
            key={part.key}
            reading
            part={part}
            answers={answers}
            readOnly={readOnly}
            onChange={session.setAnswer}
            onCommit={session.flushNow}
            currentId={session.currentId}
            focusSeq={session.focusSeq}
          />
        </div>
      </div>
      <FloatingNav session={session} />
    </div>
  )
}
