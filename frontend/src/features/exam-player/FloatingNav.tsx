import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { useNavLocked } from '../speaking/useSpeaking'
import type { ExamSession } from './useExamSession'

/**
 * Previous and next question, floating over the bottom-right of the question area. Previous exists only when the
 * attempt allows going back (forward-only attempts have no such button) and is disabled on the first question or at a
 * locked boundary; next is disabled on the last question (the review button in the footer finishes the exam).
 */
export function FloatingNav({ session }: { session: ExamSession }) {
  const { t } = useT()
  const { model, flags, statuses, current } = session
  const index = current?.index ?? 0
  const last = index >= model.questions.length - 1
  // A Speaking recording in progress is not cut by moving to another question.
  const locked = useNavLocked()
  return (
    <div className="xp-floatnav">
      {flags.navigation.allowPrevious && (
        <button
          type="button"
          className="xp-floatnav__btn xp-floatnav__btn--prev"
          aria-label={t('exam.footer.previous')}
          title={t('exam.footer.previous')}
          disabled={locked || index === 0 || statuses[index - 1]?.locked === true}
          onClick={session.previous}
        >
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="xp-floatnav__btn xp-floatnav__btn--next"
        aria-label={t('exam.footer.next')}
        title={t('exam.footer.next')}
        disabled={locked || last}
        onClick={session.next}
      >
        <ArrowRight size={22} aria-hidden="true" />
      </button>
    </div>
  )
}
