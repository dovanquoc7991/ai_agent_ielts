import { Alert } from '../../components/ui/Alert'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useSpeaking } from '../speaking/useSpeaking'
import { FloatingNav } from './FloatingNav'
import { speakingPartOf, speakingPromptOf, speakingQuestionOf, speakingQuestions } from './logic/speaking'
import { PartBox } from './PartBox'
import { MicCheck, SpeakingRecorder } from './SpeakingRecorder'
import type { ExamSession } from './useExamSession'

/**
 * Speaking inside the exam shell: the part box, then the question (or the Part 2 cue card) beside the recorder, one column
 * below the width where both fit. The footer cells and previous/next move between the questions (not while a recording
 * runs). Before the first recording the student passes the microphone check, which also explains denied, missing and
 * unsupported microphones without breaking the attempt. In the admin preview there is no recorder, only the prompts.
 */
export function SpeakingWorkspace({ session }: { session: ExamSession }) {
  const { t } = useT()
  const speaking = useSpeaking()
  const { model, current, readOnly } = session
  const questions = speakingQuestions(model, current?.sectionIndex ?? 0)
  const q = questions.find((x) => x.id === current?.id) ?? questions[0]
  if (!q) return null

  const part = speakingPartOf(q)
  const inPart = questions.filter((x) => speakingPartOf(x) === part)
  const prompt = speakingPromptOf(q)
  const question = speakingQuestionOf(q)
  const cueCard = part === 2

  let recorder
  if (!speaking) {
    recorder = (
      <Alert tone="info" role="status">
        {t('exam.speaking.previewNote')}
      </Alert>
    )
  } else if (!speaking.snapshot.loaded) {
    recorder = (
      <div role="status">
        <span className="visually-hidden">{t('exam.speaking.loading')}</span>
        <Skeleton variant="card" />
      </div>
    )
  } else if ((speaking.snapshot.takes[q.id]?.state.phase ?? 'ready') === 'ready' && speaking.snapshot.mic.phase !== 'ready' && !speaking.snapshot.takes[q.id]?.starting) {
    recorder = <MicCheck controller={speaking.controller} snapshot={speaking.snapshot} />
  } else {
    recorder = <SpeakingRecorder key={q.id} question={question} controller={speaking.controller} snapshot={speaking.snapshot} readOnly={readOnly} />
  }

  return (
    <div className="xp-workspace xp-workspace--speaking">
      <div className="xp-readtop">
        <PartBox part={model.parts[q.partIndex]} label={t('exam.speaking.partN', { n: part })} intro={t(`exam.speaking.partIntro${part}`)} />
      </div>
      <div className="xp-speak">
        <section id="xp-prompt" className="xp-pane xp-speak__prompt" role="region" aria-label={t('exam.speaking.promptRegion')} tabIndex={0}>
          <div lang="en" className="xp-speak__card">
            {prompt.topic && <p className="xp-speak__topic">{t('exam.speaking.topic', { topic: prompt.topic })}</p>}
            {!cueCard && <p className="xp-speak__count">{t('exam.speaking.questionOf', { n: inPart.indexOf(q) + 1, total: inPart.length })}</p>}
            {cueCard && <p className="xp-speak__cuelabel">{t('exam.speaking.cueCard')}</p>}
            <p className={cueCard ? 'xp-speak__cue' : 'xp-speak__question'}>{prompt.prompt}</p>
            {cueCard && prompt.bullets.length > 0 && (
              <>
                <p className="xp-speak__say">{t('exam.speaking.youShouldSay')}</p>
                <ul className="xp-speak__bullets">
                  {prompt.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
        <section id="xp-questions" className="xp-pane xp-speak__recorder" role="region" aria-label={t('exam.speaking.recorderRegion')} tabIndex={-1}>
          {recorder}
        </section>
      </div>
      <FloatingNav session={session} />
    </div>
  )
}
