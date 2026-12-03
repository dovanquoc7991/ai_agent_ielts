import type { StudentExamDetail } from '../../api'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { resolveFlags } from './logic/config'
import { minutesOf, ruleKeys } from './logic/rules'

/**
 * Pre-start page content: what the attempt will be like, derived from the config flags (not the mode name), and the
 * parts it contains. The attempt (and its timer) only starts when the candidate presses Start on the page.
 */
export function ExamInstructions({ exam }: { exam: StudentExamDetail }) {
  const { t } = useT()
  const timed = exam.time_limit_seconds !== null
  const flags = resolveFlags(exam.config, timed)
  const hasAudio = exam.sections.some((s) => s.skill === 'LISTENING')
  return (
    <div className="xs-instructions">
      <Card as="section" aria-labelledby="xs-rules-title" padding="lg">
        <h2 id="xs-rules-title" className="xs-h">
          {t('exam.instructions.rulesTitle')}
        </h2>
        <ul className="xp-rules">
          {ruleKeys(flags, timed, hasAudio).map((k) => (
            <li key={k}>{k === 'exam.rules.timed' ? t(k, { minutes: minutesOf(exam.time_limit_seconds ?? 0) }) : t(k)}</li>
          ))}
        </ul>
        {hasAudio && <p className="xs-note">{t('exam.instructions.soundCheck')}</p>}
      </Card>
      <Card as="section" aria-labelledby="xs-parts-title" padding="lg">
        <h2 id="xs-parts-title" className="xs-h">
          {t('exam.instructions.partsTitle')}
        </h2>
        <ul className="xs-parts">
          {exam.sections.flatMap((s) =>
            s.parts.map((p) => (
              <li key={`${s.position}-${p.position}`}>
                <strong>{p.label}</strong> <span className="xs-note">{t('exam.catalog.questions', { count: p.question_count })}</span>
                {p.instruction && <p lang="en">{p.instruction}</p>}
              </li>
            )),
          )}
        </ul>
      </Card>
    </div>
  )
}
