import { useRef, useState, type ChangeEvent } from 'react'
import { replaceAdminVocabTopic, type AdminTopic, type AdminTopicReport } from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Textarea } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { apiReason, fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert, useUnsavedChangesGuard } from '../ui'
import { locate, parseTopicJson, topicToJson } from './topicJson'
import './adminVocab.css'

const MAX_SHOWN = 20

/** Edit every word of a topic as JSON: the changes are checked and listed first, and saved only after that. */
export function TopicJsonEditor({ topic: latest }: { topic: AdminTopic }) {
  const { t } = useT()
  // The version being edited. A newer one replaces it only while nothing was typed; else the save is refused as stale.
  const [topic, setTopic] = useState(latest)
  const initial = topicToJson(topic)
  const [text, setText] = useState(initial)
  const [message, setMessage] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [report, setReport] = useState<AdminTopicReport | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [seen, setSeen] = useState(latest)
  if (latest !== seen) {
    setSeen(latest)
    if (latest.revision !== topic.revision && text === initial) {
      setTopic(latest)
      setText(topicToJson(latest))
      setReport(null)
    }
  }
  const guard = useUnsavedChangesGuard(text !== initial)

  const change = (next: string) => {
    setText(next)
    setMessage(null)
    setErrors([])
    setReport(null)
  }

  const fail = (error: unknown, levels: unknown[]) => {
    const fields = Object.entries(fieldErrors(error))
    if (apiReason(error) === 'stale') setMessage(t('admin.vocabulary.json.stale'))
    else if (fields.length === 0) setMessage(t('admin.vocabulary.json.failed'))
    setReport(null)
    setErrors(
      fields.map(([path, text]) => {
        const at = locate(path, levels)
        if (!at) return text
        const where = at.row === null ? at.level : t('admin.vocabulary.json.row', { level: at.level, n: at.row }) + (at.word ? ` (${at.word})` : '')
        return `${where}: ${text.replace(/levels\.\d+(\.words\.\d+)?\.?/, '')}`
      }),
    )
  }
  const send = (dryRun: boolean) => (p: { levels: unknown[]; id?: string }) => replaceAdminVocabTopic(topic.id, { ...p, revision: topic.revision, dry_run: dryRun })
  const check = useAdminMutation(send(true), { onSuccess: setReport, onError: (e, p) => fail(e, p.levels) })
  const save = useAdminMutation(send(false), { success: t('admin.vocabulary.json.saved'),
    onSuccess: ({ topic: saved }) => {
      if (!saved) return
      setTopic(saved)
      change(topicToJson(saved))
    },
    onError: (e, p) => fail(e, p.levels),
  })
  const busy = check.isPending || save.isPending

  const run = (action: typeof check) => {
    setMessage(null)
    setErrors([])
    const parsed = parseTopicJson(text, topic.id)
    if ('problem' in parsed) {
      setReport(null)
      setMessage(t(parsed.problem.key, parsed.problem.vars))
      return
    }
    action.mutate(parsed)
  }

  const openFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    try {
      change(await chosen.text())
    } catch {
      setMessage(t('admin.vocabulary.json.readFailed'))
    }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${topic.id}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const lists = report ? ([['added', report.added], ['updated', report.updated], ['deleted', report.deleted]] as const).filter(([, words]) => words.length > 0) : []
  return (
    <div className="stack">
      {guard.node}
      <div className="adm-actions">
        <Button variant="secondary" disabled={busy} onClick={() => file.current?.click()}>
          {t('admin.vocabulary.json.open')}
        </Button>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label={t('admin.vocabulary.json.open')} onChange={(e) => void openFile(e)} />
        <Button variant="secondary" onClick={download}>
          {t('admin.vocabulary.json.download')}
        </Button>
        <Button variant="ghost" disabled={busy || text === initial} onClick={() => change(initial)}>
          {t('admin.vocabulary.json.reset')}
        </Button>
      </div>
      <Textarea className="av-json" label={t('admin.vocabulary.json.label')} hint={t('admin.vocabulary.json.hint')} rows={24} spellCheck={false} disabled={busy} value={text} onChange={(e) => change(e.target.value)} />
      <FormAlert message={message} />
      {errors.length > 0 && (
        <Alert tone="error" title={t('admin.vocabulary.json.errors')}>
          <ul className="av-list">
            {errors.slice(0, MAX_SHOWN).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
            {errors.length > MAX_SHOWN && <li>{t('admin.vocabulary.json.more', { count: errors.length - MAX_SHOWN })}</li>}
          </ul>
        </Alert>
      )}
      {report && (
        <Card as="section" padding="lg" aria-labelledby="av-report-h">
          <h2 id="av-report-h" className="av-report__title">{t('admin.vocabulary.json.report')}</h2>
          <div role="status">
            {lists.length === 0 && <p>{t('admin.vocabulary.json.noChanges')}</p>}
            {lists.map(([kind, words]) => (
              <p key={kind} className={kind === 'deleted' ? 'av-report__deleted' : undefined}>
                <strong>{t(`admin.vocabulary.json.${kind}`, { count: words.length })}:</strong> {words.join(', ')}
              </p>
            ))}
            <p className="adm-note">{t('admin.vocabulary.json.unchanged', { count: report.unchanged })}</p>
          </div>
        </Card>
      )}
      <div className="adm-actions">
        <Button variant={report ? 'secondary' : 'primary'} loading={check.isPending} disabled={save.isPending || check.throttle.locked} onClick={() => run(check)}>
          {t('admin.vocabulary.json.check')}
        </Button>
        {report && (
          <Button loading={save.isPending} disabled={check.isPending || save.throttle.locked} onClick={() => run(save)}>
            {t('admin.vocabulary.json.save')}
          </Button>
        )}
      </div>
    </div>
  )
}
