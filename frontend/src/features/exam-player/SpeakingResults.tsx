import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ShieldCheck, Trash2 } from 'lucide-react'
import { deleteRecordingAudio, getRecordingPlayback, isApiError, SPEAKING_CRITERIA, type SpeakingCriteria, type SpeakingResult } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import { bandText } from '../dashboard/format'
import { RecordingPlayer } from '../speaking/RecordingPlayer'
import { examKeys } from './hooks'

function Criteria({ criteria }: { criteria: SpeakingCriteria }) {
  const { t, formatNumber } = useT()
  return (
    <dl className="xs-criteria">
      {SPEAKING_CRITERIA.map((c) => (
        <div key={c}>
          <dt>{t(`exam.speaking.criteria.${c}`)}</dt>
          <dd>{formatNumber(criteria[c], { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The take still has audio the student may listen to or delete (COMPLETE, or INTERRUPTED with the part that arrived). */
const hasAudio = (r: SpeakingResult) => r.recording !== null && (r.recording.status === 'COMPLETE' || r.recording.status === 'INTERRUPTED')

function QuestionCard({ result, index, onDelete }: { result: SpeakingResult; index: number; onDelete: () => void }) {
  const { t } = useT()
  const headingId = `xs-speaking-${result.question_id}`
  const { recording, verified } = result
  return (
    <Card as="section" padding="lg" aria-labelledby={headingId} className="xs-writing">
      <div className="xs-writing__head">
        <h3 id={headingId}>{t('exam.speaking.result.questionN', { n: index + 1, part: result.part })}</h3>
        {result.status === 'VERIFIED' ? (
          <Badge tone="success" icon={<ShieldCheck size={14} aria-hidden="true" />}>
            {t('exam.speaking.result.verified')}
          </Badge>
        ) : (
          <Badge tone="neutral">{t('exam.speaking.result.pending')}</Badge>
        )}
        {result.incomplete && <Badge tone="warning">{t('exam.speaking.result.incomplete')}</Badge>}
      </div>
      {result.prompt && (
        <p lang="en" className="xs-writing__words">
          {result.prompt}
        </p>
      )}

      {verified ? (
        <div className="xs-eval xs-eval--verified">
          <p className="xs-eval__band">{t('exam.speaking.result.verifiedBand', { band: bandText(verified.band) })}</p>
          <Criteria criteria={verified.criteria} />
          {verified.comment && <p className="xs-eval__text">{verified.comment}</p>}
          <p className="xs-note">{t('exam.speaking.result.verifiedNote')}</p>
        </div>
      ) : (
        <p className="xs-note">{t('exam.speaking.result.pendingNote')}</p>
      )}

      {result.incomplete && <p className="xs-note">{t('exam.speaking.result.incompleteNote')}</p>}
      {result.takes > 1 && <p className="xs-note">{t('exam.speaking.result.takes', { n: result.takes })}</p>}

      {recording?.can_play && (
        <div className="xs-eval">
          <RecordingPlayer load={() => getRecordingPlayback(recording.id)} label={t('exam.speaking.result.listen')} />
        </div>
      )}
      {recording?.status === 'DELETED' && <p className="xs-note">{t('exam.speaking.result.deleted')}</p>}
      {hasAudio(result) && (
        <div>
          <Button variant="ghost" leftIcon={<Trash2 size={16} aria-hidden="true" />} onClick={onDelete}>
            {t('exam.speaking.result.delete.action')}
          </Button>
        </div>
      )}
    </Card>
  )
}

/**
 * The Speaking section of the result page: one card per spoken question with the examiner's verified score (Pending until
 * then; there is no AI estimate), playback of the student's own recording when the mode allows it, an "incomplete" badge
 * when the upload never finished, and deletion of the audio (kept 12 months otherwise) after confirmation.
 */
export function SpeakingResults({ attemptId, results }: { attemptId: string; results: SpeakingResult[] }) {
  const { t } = useT()
  const queryClient = useQueryClient()
  const [target, setTarget] = useState<SpeakingResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const remove = async () => {
    if (!target?.recording) return
    setBusy(true)
    setFailed(false)
    try {
      await deleteRecordingAudio(target.recording.id)
      setTarget(null)
      await queryClient.invalidateQueries({ queryKey: examKeys.result(attemptId) })
    } catch (error) {
      // 404 means it is already gone: the list is re-read either way.
      if (isApiError(error) && error.status === 404) {
        setTarget(null)
        await queryClient.invalidateQueries({ queryKey: examKeys.result(attemptId) })
      } else setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="xs-writing-results" aria-labelledby="xs-speaking-title">
      <h2 id="xs-speaking-title" className="xs-h">
        {t('exam.speaking.result.title')}
      </h2>
      {results.map((r, i) => (
        <QuestionCard
          key={r.question_id}
          result={r}
          index={i}
          onDelete={() => {
            setFailed(false)
            setTarget(r)
          }}
        />
      ))}
      <ConfirmDialog
        open={target !== null}
        title={t('exam.speaking.result.delete.title')}
        confirmLabel={t('exam.speaking.result.delete.confirm')}
        cancelLabel={t('exam.speaking.result.delete.cancel')}
        destructive
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setTarget(null)}
      >
        <div className="xs-consent">
          <p className="xs-consent__text">{t('exam.speaking.result.delete.text')}</p>
          <p className="xs-note">{t('exam.speaking.result.delete.retention')}</p>
          {failed && (
            <Alert tone="error" role="alert">
              {t('exam.speaking.result.delete.failed')}
            </Alert>
          )}
        </div>
      </ConfirmDialog>
    </section>
  )
}
