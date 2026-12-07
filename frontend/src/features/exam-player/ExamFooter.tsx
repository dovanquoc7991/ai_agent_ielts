import { useMemo, useState } from 'react'
import { Check, Flag, ListChecks } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { useBreakpoint } from '../../components/ui/useMediaQuery'
import { useT } from '../../i18n/i18nContext'
import { navCells } from './logic/content'
import { sectionName } from './labels'
import { QuestionNavigator } from './QuestionNavigator'
import type { ExamSession } from './useExamSession'

/**
 * Footer, one row: the navigator (the current part open, the other parts collapsed), the flag button when flagging is
 * on, and the check button that opens the review screen. Previous and next float over the questions (FloatingNav).
 * Below 640px the navigator moves into a bottom sheet behind a "Questions" button.
 */
export function ExamFooter({ session, onReview }: { session: ExamSession; onReview: () => void }) {
  const { t } = useT()
  const breakpoint = useBreakpoint()
  const [sheet, setSheet] = useState(false)
  const { model, flags, statuses, current, readOnly } = session
  const last = (current?.index ?? 0) >= model.questions.length - 1
  const flagged = current ? (session.answers[current.id]?.flagged ?? false) : false
  const reviewLabel = last ? t('exam.footer.finish') : t('exam.footer.review')

  // A full mock numbers each section from 1: name the section and count within it.
  const section = sectionName(t, current ? model.parts[current.partIndex] : undefined)
  const sectionTotal = current ? model.questions.filter((q) => q.sectionIndex === current.sectionIndex).length : 0
  const cells = useMemo(() => navCells(model.questions, statuses), [model.questions, statuses])

  const pick = (id: string) => {
    setSheet(false)
    session.goTo(id)
  }
  const toggleFlag = () => current && session.toggleFlag(current.id)

  return (
    <footer className="xp-footer">
      <div className="xp-footer__nav">
        {breakpoint === 'mobile' ? (
          <div className="xp-footer__mobile">
            <span className="xp-footer__count">
              {section
                ? t('exam.footer.sectionQuestionOf', { section, n: current?.number ?? 0, total: sectionTotal })
                : t('exam.footer.questionOf', { n: current?.number ?? 0, total: model.questions.length })}
            </span>
            <Button variant="secondary" size="sm" leftIcon={<ListChecks size={16} aria-hidden="true" />} onClick={() => setSheet(true)}>
              {t('exam.footer.questions')}
            </Button>
            <Modal open={sheet} onClose={() => setSheet(false)} title={t('exam.nav.label')} size="sm">
              <QuestionNavigator parts={model.parts} statuses={statuses} cells={cells} onSelect={pick} expandAll />
            </Modal>
          </div>
        ) : (
          <QuestionNavigator parts={model.parts} statuses={statuses} cells={cells} onSelect={pick} />
        )}
      </div>
      {flags.review.allowFlag && (
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          aria-label={flagged ? t('exam.footer.unflag') : t('exam.footer.flag')}
          title={flagged ? t('exam.footer.unflag') : t('exam.footer.flag')}
          aria-pressed={flagged}
          disabled={readOnly || !current}
          onClick={toggleFlag}
        >
          <Flag size={20} aria-hidden="true" fill={flagged ? 'currentColor' : 'none'} />
        </Button>
      )}
      <button type="button" className="xp-footer__review" aria-label={reviewLabel} title={reviewLabel} onClick={onReview}>
        <Check size={22} aria-hidden="true" />
      </button>
    </footer>
  )
}
