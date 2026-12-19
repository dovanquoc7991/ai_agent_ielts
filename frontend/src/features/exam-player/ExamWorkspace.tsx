import { Alert } from '../../components/ui/Alert'
import { useT } from '../../i18n/i18nContext'
import { AudioPlayer } from './AudioPlayer'
import { FloatingNav } from './FloatingNav'
import type { AudioState } from './logic/audio'
import { READING_ENABLED, SPEAKING_ENABLED, WRITING_ENABLED } from './logic/release'
import { QuestionPanel } from './QuestionPanel'
import { ReadingWorkspace } from './ReadingWorkspace'
import { SpeakingWorkspace } from './SpeakingWorkspace'
import { WritingWorkspace } from './WritingWorkspace'
import type { ExamSession } from './useExamSession'

interface Props {
  session: ExamSession
  onAudioState: (partKey: string, state: AudioState) => void
  /** The shell keeps one function per part that pauses, resumes or starts its audio (the header button). */
  onAudioRunner: (partKey: string, run: () => void) => void
  /** True until some audio has started: the current part's player then shows the start screen. */
  audioGate: boolean
}

/**
 * Chooses the workspace by the skill of the current part (Listening, Reading, Writing and Speaking are served) and owns the page
 * scroll contract: the question column scrolls on its own and the previous/next buttons float over its
 * bottom-right corner. The recordings have no bar: their status and controls live in the header.
 */
export function ExamWorkspace({ session, onAudioState, onAudioRunner, audioGate }: Props) {
  const { t } = useT()
  const { model, current, flags, answers, readOnly } = session
  const part = model.parts[current?.partIndex ?? 0]

  if (!part) return <Alert tone="warning">{t('exam.player.empty')}</Alert>
  const skill = (model.questions.find((q) => q.partIndex === part.partIndex) ?? model.questions[0])?.group.skill
  if (skill === 'READING' && READING_ENABLED) return <ReadingWorkspace session={session} />
  if (skill === 'WRITING' && WRITING_ENABLED) return <WritingWorkspace session={session} />
  if (skill === 'SPEAKING' && SPEAKING_ENABLED) return <SpeakingWorkspace session={session} />
  if (skill !== undefined && skill !== 'LISTENING') return <Alert tone="warning">{t('exam.player.unsupportedType')}</Alert>

  return (
    <div className="xp-workspace xp-workspace--listening">
      {/* Every part's player stays mounted so audio started in one part keeps playing while the candidate moves on. */}
      {model.parts.map((p) =>
        p.passage?.audio ? (
          <div key={p.key} hidden={p.partIndex !== part.partIndex} className="xp-audiobar">
            <AudioPlayer
              media={p.passage.audio}
              label={t('exam.audio.label', { part: p.label })}
              audio={flags.audio}
              disabled={readOnly}
              onStateChange={(state) => onAudioState(p.key, state)}
              onRunner={(run) => onAudioRunner(p.key, run)}
              gate={audioGate}
            />
          </div>
        ) : null,
      )}
      <QuestionPanel
        part={part}
        answers={answers}
        readOnly={readOnly}
        onChange={session.setAnswer}
        onCommit={session.flushNow}
        currentId={session.currentId}
        focusSeq={session.focusSeq}
      />
      <FloatingNav session={session} />
    </div>
  )
}
