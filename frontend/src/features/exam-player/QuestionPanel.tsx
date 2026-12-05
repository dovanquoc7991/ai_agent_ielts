import { useEffect, type Ref } from 'react'
import type { StudentGroup } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { rec, str } from '../exams/json'
import { SafeHtml } from '../exams/SafeHtml'
import { AnswerPanel } from './answers/AnswerPanel'
import { questionDomId } from './answers/types'
import type { AnswerMap, PartView } from './logic/content'
import { emphasiseLimits } from './logic/instruction'

interface Props {
  part: PartView
  answers: AnswerMap
  readOnly: boolean
  onChange: (questionId: string, value: string) => void
  onCommit: () => void
  currentId: string | null
  /** Bumped by the shell when the candidate moves to a question: focus goes to it. */
  focusSeq: number
  /** Reading: the passage has its own pane, so the part box says "Read the text" and the body is not repeated here. */
  reading?: boolean
  ref?: Ref<HTMLElement>
}

/** A matching group whose column heading says the same as its title shows the heading only (the column heading is the title). */
function repeatsHeading(group: StudentGroup): boolean {
  const p = rec(group.payload)
  const title = (group.title ?? '').trim().toLowerCase()
  return title !== '' && [str(p.items_heading), str(p.options_heading)].some((h) => h.trim().toLowerCase() === title)
}

/**
 * The scrolling question column of the current part: the part box, optional passage text, then the groups with
 * their instructions and answer components. Authored content is English whatever the UI language is (`lang="en"`);
 * the sentence in the part box is interface text and follows the UI language.
 */
export function QuestionPanel({ part, answers, readOnly, onChange, onCommit, currentId, focusSeq, reading = false, ref }: Props) {
  const { t } = useT()

  useEffect(() => {
    if (focusSeq === 0 || currentId === null) return
    const el = document.getElementById(questionDomId(currentId))
    if (!el) return
    el.focus({ preventScroll: true })
    el.scrollIntoView?.({ block: 'center' })
  }, [focusSeq, currentId, part.key])

  return (
    <section ref={ref} id="xp-questions" className="xp-pane" role="region" aria-labelledby="xp-questions-label" tabIndex={0}>
      <span id="xp-questions-label" className="visually-hidden">
        {t('exam.player.questionsRegion')}
      </span>
      <div className="xp-content">
        <div className="xp-partbox">
          <p className="xp-partbox__label" lang="en">
            {part.label}
          </p>
          {part.first !== null && (
            <p className="xp-partbox__intro">
              {part.first === part.last
                ? t(reading ? 'exam.reading.partIntroOne' : 'exam.player.partIntroOne', { n: part.first })
                : t(reading ? 'exam.reading.partIntro' : 'exam.player.partIntro', { from: part.first, to: part.last ?? part.first })}
            </p>
          )}
          {part.instruction && (
            <p className="xp-partbox__note" lang="en">
              {part.instruction}
            </p>
          )}
        </div>
        <div lang="en" className="xp-content__body">
          {!reading && part.passage?.body && <SafeHtml html={part.passage.body} className="xp-passage" />}
          {part.items.map((item) => {
            const nums = item.group.questions.map((q) => q.number).filter((n): n is number => n !== null)
            const first = nums.length > 0 ? Math.min(...nums) : null
            const last = nums.length > 0 ? Math.max(...nums) : null
            const headingId = `xp-group-${item.group.id}`
            return (
              <section key={item.group.id} className="xp-group" aria-labelledby={headingId}>
                <h2 id={headingId} className="xp-group__title">
                  {first === null
                    ? item.group.title
                    : first === last
                      ? t('exam.player.questionN', { n: first })
                      : t('exam.player.questionsRange', { from: first, to: last ?? first })}
                </h2>
                {item.group.instruction && (
                  <p className="xp-group__instruction">
                    {emphasiseLimits(item.group.instruction).map((s, i) => (s.strong ? <strong key={i}>{s.text}</strong> : s.text))}
                  </p>
                )}
                {item.group.title && first !== null && !repeatsHeading(item.group) && <p className="xp-group__subtitle">{item.group.title}</p>}
                <AnswerPanel
                  group={item.group}
                  answers={answers}
                  readOnly={readOnly}
                  onChange={onChange}
                  onCommit={onCommit}
                  currentId={currentId}
                />
              </section>
            )
          })}
        </div>
      </div>
    </section>
  )
}
