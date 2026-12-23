import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type Ref, type UIEvent } from 'react'
import { cx } from '../../components/ui/cx'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { annotatableText, SafeHtml } from '../exams/SafeHtml'
import '../exams/exams.css'
import { AnnotationLayer, makeAnnotate } from './AnnotationLayer'
import { FloatingNav } from './FloatingNav'
import { NotesPanel } from './NotesPanel'
import { matchesText } from './logic/annotations'
import { useAnnotationsContext } from './useAnnotations'
import { PartBox } from './PartBox'
import type { PartView } from './logic/content'
import { headingSlotId, headingSlots } from './logic/paragraphs'
import { QuestionPanel } from './QuestionPanel'
import { SplitDivider, useSplitPane } from './SplitPane'
import type { ExamSession } from './useExamSession'

type Tab = 'passage' | 'questions'
const TAB_PREFIX = 'xp-read'

/** The passage of one part: "READING PASSAGE n", its title and the body through the safe HTML renderer. Memoised so typing an answer never re-renders a long text. */
const PassagePane = memo(function PassagePane({ part, slotsOn, readOnly, ref }: { part: PartView; slotsOn: boolean; readOnly: boolean; ref?: Ref<HTMLElement> }) {
  const { t } = useT()
  const passage = part.passage
  // Imported passages start with their own title line: show it once (the heading stays for screen readers).
  const bodyStartsWithTitle = useMemo(() => {
    const title = (passage?.title ?? '').trim().toLowerCase()
    const start = (passage?.body ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
    return title !== '' && start.startsWith(title)
  }, [passage?.title, passage?.body])
  // An empty host above each lettered paragraph that has a heading question; the chip board of the group fills it. Only when the panes are side by side: in the tab layout the passage is hidden while answering, so the questions pane lists them.
  const slots = useMemo(() => (slotsOn ? headingSlots(part) : new Map<string, string>()), [part, slotsOn])
  const lead = useCallback((letter: string) => (slots.has(letter) ? <div id={headingSlotId(slots.get(letter) ?? '')} className="xp-headslot" /> : null), [slots])
  // Highlights and notes of this part: drawn only while they still match the text they were made on. The marks are
  // rebuilt only when a range changes, so typing in a note never re-renders the passage.
  const ann = useAnnotationsContext()
  const bodyRef = useRef<HTMLDivElement>(null)
  const text = useMemo(() => annotatableText(passage?.body ?? ''), [passage?.body])
  const all = ann?.parts[part.key]
  const live = (all ?? []).filter((a) => matchesText(a, text)).map(({ id, kind, start, end }) => ({ id, kind, start, end }))
  const sig = live.map((m) => `${m.id}:${m.kind}:${m.start}:${m.end}`).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `sig` is the identity of `live`
  const marks = useMemo(() => live, [sig])
  const active = ann?.active ?? null
  const annotate = useMemo(() => (marks.length > 0 ? makeAnnotate(marks, active) : undefined), [marks, active])
  return (
    <section ref={ref} id="xp-passage" className="xp-pane xp-pane--passage" role="region" aria-labelledby="xp-passage-label xp-passage-title" tabIndex={0}>
      <div className="xp-reading">
        <p id="xp-passage-label" className="visually-hidden">
          {t('exam.reading.passageN', { n: part.position })}
        </p>
        <div lang="en">
          <h2 id="xp-passage-title" className={bodyStartsWithTitle ? 'visually-hidden' : 'xp-reading__title'}>
            {passage?.title}
          </h2>
          {passage?.body && (
            <div ref={bodyRef}>
              <SafeHtml html={passage.body} className="xp-passage xp-reading__body" paragraphLead={slots.size > 0 ? lead : undefined} annotate={annotate} />
              <AnnotationLayer rootRef={bodyRef} partKey={part.key} readOnly={readOnly} />
            </div>
          )}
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

  const splitPane = useSplitPane()
  const { wide, boxRef } = splitPane
  const split = wide && hasPassage
  const tabbed = !wide && hasPassage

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
      <div className="xp-readbody">
      <div
        ref={boxRef}
        className={cx('xp-read', split && 'xp-read--split')}
        style={split ? { gridTemplateColumns: splitPane.columns } : undefined}
        onScrollCapture={remember}
      >
        {hasPassage && (
          <div key="passage" {...panel('passage')}>
            <PassagePane key={part.key} part={part} slotsOn={split} readOnly={readOnly} />
          </div>
        )}
        {split && (
          <SplitDivider
            key="divider"
            split={splitPane}
            label={t('exam.reading.divider')}
            valueText={t('exam.reading.dividerValue', { n: splitPane.ratio })}
            controls="xp-passage xp-questions"
          />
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
      </div>
      <FloatingNav session={session} />
      {hasPassage && <NotesPanel parts={model.parts} readOnly={readOnly} />}
    </div>
  )
}
