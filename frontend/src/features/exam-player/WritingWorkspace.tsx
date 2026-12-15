import { useEffect } from 'react'
import { Tabs, panelId, tabId } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { rec, str } from '../exams/json'
import { AttemptImage } from './answers/AttemptImage'
import { questionDomId } from './answers/types'
import { saveIndicatorOf } from './logic/playerMachine'
import { countWords } from './logic/wordCount'
import type { ExamSession } from './useExamSession'

const TAB_PREFIX = 'xp-write'
const COUNT_ID = 'xp-write-count'
const MIN_ID = 'xp-write-min'

/** The server default when a task carries no `min_words` (Task 1 150, Task 2 250). */
const defaultMinWords = (taskType: string) => (taskType === 'WRITING_TASK_2' ? 250 : 150)

/**
 * Writing: the task prompt (and its image) beside a plain-text editor with a live word count, and a tab per task.
 * The text goes through the same autosave queue as every other answer (the header shows the state, a line under the
 * editor repeats it in words), so a refresh restores it from the server and leaving with unsaved text asks first.
 * The minimum is guidance only: nothing is blocked below it.
 */
export function WritingWorkspace({ session }: { session: ExamSession }) {
  const { t } = useT()
  const { model, current, answers, readOnly, state, focusSeq } = session
  const tasks = model.questions.filter((q) => q.group.skill === 'WRITING' && q.sectionIndex === (current?.sectionIndex ?? 0))
  const task = tasks.find((q) => q.id === current?.id) ?? tasks[0]

  useEffect(() => {
    if (focusSeq === 0 || !task) return
    // Arrowing through the task tabs keeps the focus on the tabs; the navigator and the footer buttons move it to the editor.
    if (document.activeElement?.getAttribute('role') === 'tab') return
    document.getElementById(questionDomId(task.id))?.focus({ preventScroll: true })
  }, [focusSeq, task])

  if (!task) return null
  const index = tasks.indexOf(task)
  const tabbed = tasks.length > 1
  const text = answers[task.id]?.value ?? ''
  const words = countWords(text)
  const payload = rec(task.group.payload)
  const min = Number(payload.min_words) > 0 ? Number(payload.min_words) : defaultMinWords(task.group.question_type)
  const metMin = words >= min
  const imageId = str(payload.image_asset_id)
  const prompt = str(rec(task.question.payload).prompt)
  const indicator = saveIndicatorOf(state)
  const taskName = t('exam.writing.taskN', { n: index + 1 })

  return (
    <div className="xp-workspace xp-workspace--writing">
      {tabbed && (
        <Tabs
          ariaLabel={t('exam.writing.tabsLabel')}
          idPrefix={TAB_PREFIX}
          value={task.id}
          onChange={(id) => session.goTo(id)}
          tabs={tasks.map((q, i) => ({ id: q.id, label: t('exam.writing.taskN', { n: i + 1 }) }))}
        />
      )}
      <section
        id={tabbed ? panelId(TAB_PREFIX, task.id) : 'xp-questions'}
        className="xp-pane"
        role={tabbed ? 'tabpanel' : 'region'}
        aria-label={tabbed ? undefined : taskName}
        aria-labelledby={tabbed ? tabId(TAB_PREFIX, task.id) : undefined}
      >
        <div className="xp-writing">
          <div className="xp-writing__prompt" lang="en">
            <h2 className="xp-group__title">{task.group.title || taskName}</h2>
            {task.group.instruction && <p className="xp-group__instruction">{task.group.instruction}</p>}
            {prompt && <p className="xp-writing__text">{prompt}</p>}
            {imageId && <AttemptImage mediaId={imageId} alt={t('exam.writing.imageAlt')} />}
          </div>
          <div className="xp-writing__editor">
            <label htmlFor={questionDomId(task.id)} className="xp-writing__label">
              {t('exam.writing.editorLabel')}
            </label>
            <textarea
              id={questionDomId(task.id)}
              className="field__input field__textarea xp-writing__input"
              lang="en"
              value={text}
              readOnly={readOnly}
              aria-describedby={`${COUNT_ID} ${MIN_ID}`}
              onChange={(e) => session.setAnswer(task.id, e.target.value)}
              onBlur={() => void session.flushNow()}
            />
            <div className="xp-writing__meta">
              {/* Quiet: read when the editor takes focus (aria-describedby), not on every keystroke. */}
              <p id={COUNT_ID} className="xp-writing__count">
                {t('exam.writing.words', { n: words })}
              </p>
              {/* Changes only when the minimum is crossed, so the announcement is rare. */}
              <p id={MIN_ID} role="status" className={metMin ? 'xp-writing__min xp-writing__min--met' : 'xp-writing__min'}>
                {metMin ? t('exam.writing.minReached', { min }) : t('exam.writing.minGuidance', { min })}
              </p>
              <p role="status" className={`xp-writing__save xp-writing__save--${indicator}`} data-state={indicator}>
                {t(`exam.save.${indicator}`)}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
