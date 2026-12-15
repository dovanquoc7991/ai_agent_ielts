import { useEffect, useState } from 'react'
import { cx } from '../../components/ui/cx'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { rec, str } from '../exams/json'
import { AttemptImage } from './answers/AttemptImage'
import { questionDomId } from './answers/types'
import { FloatingNav } from './FloatingNav'
import { saveIndicatorOf } from './logic/playerMachine'
import { countWords } from './logic/wordCount'
import { PartBox } from './PartBox'
import { SplitDivider, useSplitPane } from './SplitPane'
import type { ExamSession } from './useExamSession'

type Tab = 'prompt' | 'answer'
const TAB_PREFIX = 'xp-write'
const COUNT_ID = 'xp-write-count'
const MIN_ID = 'xp-write-min'

/** The server default when a task carries no `min_words` (Task 1 150, Task 2 250). */
const defaultMinWords = (taskType: string) => (taskType === 'WRITING_TASK_2' ? 250 : 150)
/** The suggested time when a task carries no minutes (Task 1 20, Task 2 40). */
const defaultMinutes = (taskType: string) => (taskType === 'WRITING_TASK_2' ? 40 : 20)
/** The prompt is plain text: paragraphs split on a blank line, a "**bold**" run is marked with double asterisks (rendered as elements, never as HTML). */
const promptParagraphs = (prompt: string) => prompt.split(/\n\s*\n/).filter((p) => p.trim() !== '')
const positive =(value: unknown) => (Number(value) > 0 ? Number(value) : null)

/**
 * Writing: the part box, then the task prompt (and its image) beside a plain-text editor, split like Reading (a
 * draggable, keyboard-operable divider; two tabs below the width where both panes fit). The part cells in the footer
 * and previous/next move between the tasks. The text goes through the same autosave queue as every other answer: the
 * header shows the state and a hidden live region repeats it in words, so a refresh restores the text from the server
 * and leaving with unsaved text asks first. The minimum is guidance only: nothing is blocked below it, and it is
 * announced (not shown) when it is crossed.
 */
export function WritingWorkspace({ session }: { session: ExamSession }) {
  const { t } = useT()
  const { model, current, answers, readOnly, state, focusSeq } = session
  const tasks = model.questions.filter((q) => q.group.skill === 'WRITING' && q.sectionIndex === (current?.sectionIndex ?? 0))
  const task = tasks.find((q) => q.id === current?.id) ?? tasks[0]

  const splitPane = useSplitPane()
  const { wide, boxRef } = splitPane
  const [tab, setTab] = useState<Tab>('prompt')
  // Moving to a task (footer cell, previous/next) shows the editor; the prompt is one tap away.
  const [seenFocus, setSeenFocus] = useState(focusSeq)
  if (seenFocus !== focusSeq) {
    setSeenFocus(focusSeq)
    setTab('answer')
  }

  useEffect(() => {
    if (focusSeq === 0 || !task) return
    document.getElementById(questionDomId(task.id))?.focus({ preventScroll: true })
  }, [focusSeq, task])

  if (!task) return null
  const tabbed = !wide
  const index = tasks.indexOf(task)
  const text = answers[task.id]?.value ?? ''
  const words = countWords(text)
  const payload = rec(task.group.payload)
  const type = task.group.question_type
  const min = positive(payload.min_words) ?? defaultMinWords(type)
  const minutes = positive(payload.suggested_minutes) ?? defaultMinutes(type)
  const metMin = words >= min
  const imageId = str(payload.image_asset_id)
  const prompt = str(rec(task.question.payload).prompt)
  const indicator = saveIndicatorOf(state)
  const partName = t('exam.writing.partN', { n: index + 1 })

  const panel = (which: Tab) => ({
    className: 'xp-read__panel',
    hidden: tabbed && tab !== which,
    ...(tabbed ? { role: 'tabpanel', id: panelId(TAB_PREFIX, which), 'aria-labelledby': tabId(TAB_PREFIX, which) } : {}),
  })

  return (
    <div className="xp-workspace xp-workspace--writing">
      <div className="xp-readtop">
        <PartBox part={model.parts[task.partIndex]} label={partName} intro={t('exam.writing.partIntro', { minutes, min })} />
      </div>
      {tabbed && (
        <Tabs
          ariaLabel={t('exam.writing.tabsLabel')}
          idPrefix={TAB_PREFIX}
          value={tab}
          onChange={(id) => setTab(id as Tab)}
          tabs={[
            { id: 'prompt', label: t('exam.writing.tabPrompt') },
            { id: 'answer', label: t('exam.writing.tabAnswer') },
          ]}
        />
      )}
      <div ref={boxRef} className={cx('xp-read', wide && 'xp-read--split')} style={wide ? { gridTemplateColumns: splitPane.columns } : undefined}>
        <div key="prompt" {...panel('prompt')}>
          <section id="xp-prompt" className="xp-pane xp-pane--passage" role="region" aria-labelledby="xp-prompt-title" tabIndex={0}>
            <div className="xp-writing__prompt" lang="en">
              <h2 id="xp-prompt-title" className="visually-hidden">
                {task.group.title || partName}
              </h2>
              {task.group.instruction && <p className="xp-writing__text">{task.group.instruction}</p>}
              {promptParagraphs(prompt).map((para, i) => (
                <p key={i} className="xp-writing__text">
                  {para.split(/\*\*(.+?)\*\*/s).map((chunk, j) => (j % 2 === 1 ? <strong key={j}>{chunk}</strong> : chunk))}
                </p>
              ))}
              {imageId && <AttemptImage mediaId={imageId} alt={t('exam.writing.imageAlt')} />}
            </div>
          </section>
        </div>
        {wide && (
          <SplitDivider
            key="divider"
            split={splitPane}
            label={t('exam.writing.divider')}
            valueText={t('exam.writing.dividerValue', { n: splitPane.ratio })}
            controls="xp-prompt xp-questions"
          />
        )}
        <div key="answer" {...panel('answer')}>
          <section id="xp-questions" className="xp-pane" role="region" aria-label={partName}>
            <div className="xp-writing__editor">
              <textarea
                id={questionDomId(task.id)}
                className="xp-writing__input"
                lang="en"
                aria-label={t('exam.writing.editorLabel')}
                value={text}
                readOnly={readOnly}
                aria-describedby={`${COUNT_ID} ${MIN_ID}`}
                onChange={(e) => session.setAnswer(task.id, e.target.value)}
                onBlur={() => void session.flushNow()}
              />
              {/* Quiet: read when the editor takes focus (aria-describedby), not on every keystroke. */}
              <p id={COUNT_ID} className="xp-writing__count">
                {t('exam.writing.words', { n: words })}
              </p>
              {/* Not shown: changes only when the minimum is crossed, so the announcement is rare. */}
              <p id={MIN_ID} role="status" className="visually-hidden">
                {metMin ? t('exam.writing.minReached', { min }) : t('exam.writing.minGuidance', { min })}
              </p>
              {/* Not shown (the header carries the indicator): the save state in words for screen readers. */}
              <p role="status" className="visually-hidden" data-state={indicator}>
                {t(`exam.save.${indicator}`)}
              </p>
            </div>
          </section>
        </div>
      </div>
      <FloatingNav session={session} />
    </div>
  )
}
