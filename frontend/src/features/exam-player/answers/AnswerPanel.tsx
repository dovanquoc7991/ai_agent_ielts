import { Alert } from '../../../components/ui/Alert'
import { useT } from '../../../i18n/i18nContext'
import { familyOf } from '../../exams/families'
import { list, rec } from '../../exams/json'
import { MultiChoiceAnswer, SingleChoiceAnswer, TriStateAnswer } from './ChoiceAnswers'
import { GapAnswer } from './GapAnswers'
import { MatchAnswer } from './MatchAnswers'
import type { AnswerProps } from './types'

/**
 * Picks the answer component by question-type FAMILY (types are data). Diagram groups use option chips when the group
 * has a lettered option list and typed gaps otherwise. Families the player does not serve yet (Writing, Speaking)
 * show a notice instead of guessing.
 */
export function AnswerPanel(props: AnswerProps) {
  const { t } = useT()
  const family = familyOf(props.group.question_type)
  switch (family) {
    case 'singleChoice':
      return <SingleChoiceAnswer {...props} />
    case 'multiChoice':
      return <MultiChoiceAnswer {...props} />
    case 'trueFalse':
      return <TriStateAnswer {...props} />
    case 'matching':
      return <MatchAnswer {...props} />
    case 'diagram':
      return list(rec(props.group.payload).options).length > 0 ? <MatchAnswer {...props} /> : <GapAnswer {...props} />
    case 'completion':
      return <GapAnswer {...props} />
    default:
      return <Alert tone="warning">{t('exam.player.unsupportedType')}</Alert>
  }
}
