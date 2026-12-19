import { useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check, Plus, Trash2 } from 'lucide-react'
import {
  ADMIN_LEVELS,
  bulkAddAdminStationWords,
  bulkCreateAdminVocabWords,
  draftAdminVocabWords,
  type AdminLevelName,
  type AdminWordFields,
  type AiDraftMeta,
  isApiError,
  type AiWordDraft,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Checkbox, Select, TextField, Textarea } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import { AiErrorAlert, AiNotice, useCloseGuard } from './aiDraft'
import './adminVocab.css'

const MAX_EXAMPLES = 10
const REQUIRED = ['word', 'part_of_speech', 'vietnamese_meaning', 'english_definition'] as const

interface Row {
  key: number
  include: boolean
  /** `saved` and `skipped` (the server found a duplicate) are settled: not sent again. */
  state: 'draft' | 'saved' | 'skipped'
  level: AdminLevelName | null
  word: string
  part_of_speech: string
  ipa_uk: string
  vietnamese_meaning: string
  english_definition: string
  examples: string[]
  duplicate_of: AiWordDraft['duplicate_of']
  errors: Record<string, string>
  note?: string
}

const toRow = (d: AiWordDraft, key: number): Row => ({
  key,
  include: d.duplicate_of === null,
  state: 'draft',
  level: d.level,
  word: d.word,
  part_of_speech: d.part_of_speech,
  ipa_uk: d.ipa_uk ?? '',
  vietnamese_meaning: d.vietnamese_meaning,
  english_definition: d.english_definition,
  examples: d.examples.length ? d.examples : [''],
  duplicate_of: d.duplicate_of,
  errors: {},
})

type SaveWord = AdminWordFields & { level?: AdminLevelName }

/**
 * Add words to an IELTS topic (`topicId`) or to a pack station (`stationId`, no level) with AI: editable drafts,
 * only the ticked ones are saved, in one request. `excluded` is how many words of the station the AI is told to skip.
 */
export function AiWordsModal({ topicId, stationId, excluded, onClose }: { topicId?: string; stationId?: string; excluded?: number; onClose: () => void }) {
  const { t } = useT()
  const [count, setCount] = useState('10')
  const [level, setLevel] = useState('')
  const [notes, setNotes] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [meta, setMeta] = useState<AiDraftMeta | null>(null)
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const next = useRef(0)
  const generate = useMutation({
    mutationFn: draftAdminVocabWords,
    onSuccess: (data) => {
      setMeta(data)
      setResult(null)
      setFailed(false)
      setRows(data.drafts.map((d) => toRow(d, next.current++)))
    },
  })
  const save = useAdminMutation(async (vars: { keys: number[]; words: SaveWord[] }) => {
    if (!stationId) return bulkCreateAdminVocabWords(topicId ?? '', vars.words.map((w) => ({ ...w, level: w.level ?? 'Basic' })))
    // The station report has no row index: rows are matched by their word.
    const report = await bulkAddAdminStationWords(stationId, { words: vars.words })
    const indexOf = (word: string) => vars.words.findIndex((w) => w.word.toLowerCase() === word.toLowerCase())
    return {
      created: [...report.created, ...report.attached].map((c) => ({ index: indexOf(c.word), id: c.id, word: c.word })),
      skipped: report.skipped.map((s) => ({ index: indexOf(s.word), word: s.word, reason: s.reason, message: s.message })),
    }
  }, {
    onSuccess: (data, vars) => {
      const created = new Set(data.created.map((c) => vars.keys[c.index]))
      const skipped = new Map(data.skipped.map((s) => [vars.keys[s.index], s.message]))
      setRows((cur) =>
        cur.map((r) =>
          created.has(r.key)
            ? { ...r, state: 'saved', include: false, errors: {} }
            : skipped.has(r.key)
              ? { ...r, state: 'skipped', include: false, note: skipped.get(r.key) }
              : r,
        ),
      )
      setResult({ created: data.created.length, skipped: data.skipped.length })
    },
    onError: (error, vars) => {
      // `words.N.field` -> the Nth row that was sent.
      const byRow = new Map<number, Record<string, string>>()
      let mapped = false
      if (isApiError(error)) {
        for (const [path, msgs] of Object.entries(error.errors ?? {})) {
          const m = /^words\.(\d+)\.([a-z_]+)/.exec(path)
          const key = m ? vars.keys[Number(m[1])] : undefined
          if (!m || key === undefined || !msgs[0]) continue
          const cur = byRow.get(key) ?? {}
          cur[m[2]] ??= msgs[0]
          byRow.set(key, cur)
          mapped = true
        }
      }
      setRows((cur) => cur.map((r) => (byRow.has(r.key) ? { ...r, errors: byRow.get(r.key)! } : r)))
      setFailed(!mapped)
    },
  })
  const dirty = rows.some((r) => r.state === 'draft')
  const guard = useCloseGuard(dirty, onClose)

  const n = Number(count)
  const countOk = Number.isInteger(n) && n >= 1 && n <= 30
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (!countOk) return
    generate.mutate({
      ...(stationId ? { station: stationId } : { topic_slug: topicId }),
      count: n,
      ...(level && !stationId ? { level: level as AdminLevelName } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    })
  }
  const patch = (key: number, p: Partial<Row>) => setRows((cur) => cur.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const edit = (r: Row, field: string, p: Partial<Row>) => patch(r.key, { ...p, errors: { ...r.errors, [field]: '' } })

  const selected = rows.filter((r) => r.include && r.state === 'draft')
  const required = t('admin.vocabulary.form.required')
  const saveSelected = () => {
    setFailed(false)
    const problems = new Map<number, Record<string, string>>()
    for (const r of selected) {
      const e: Record<string, string> = {}
      for (const k of REQUIRED) if (!r[k].trim()) e[k] = required
      if (!r.examples.some((x) => x.trim())) e.examples = required
      if (Object.keys(e).length) problems.set(r.key, e)
    }
    setRows((cur) => cur.map((r) => (problems.has(r.key) ? { ...r, errors: problems.get(r.key)! } : r.include && r.state === 'draft' ? { ...r, errors: {} } : r)))
    if (problems.size) return
    // `duplicate_of` is display only and never sent.
    save.mutate({
      keys: selected.map((r) => r.key),
      words: selected.map((r) => ({
        ...(stationId || !r.level ? {} : { level: r.level }),
        word: r.word.trim(),
        part_of_speech: r.part_of_speech.trim(),
        ipa_uk: r.ipa_uk.trim() || null,
        vietnamese_meaning: r.vietnamese_meaning.trim(),
        english_definition: r.english_definition.trim(),
        examples: r.examples.map((x) => x.trim()).filter(Boolean),
      })),
    })
  }

  return (
    <Modal
      open
      onClose={guard.request}
      title={t('admin.vocabulary.aiWords.title')}
      size="lg"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={guard.request} disabled={save.isPending}>
            {t('common.close')}
          </Button>
          {rows.length > 0 && (
            <Button loading={save.isPending} disabled={selected.length === 0 || save.throttle.locked} onClick={saveSelected}>
              {t('admin.vocabulary.ai.saveSelected', { count: selected.length })}
            </Button>
          )}
        </>
      }
    >
      <div className="av-form">
        <AiNotice />
        {stationId && excluded !== undefined && <p className="adm-note">{t('admin.vocabulary.words.aiExcluded', { count: excluded })}</p>}
        <form className="av-form" onSubmit={submit} noValidate>
          <div className="adm-grid2">
            <TextField label={t('admin.vocabulary.ai.count')} type="number" min={1} max={30} required value={count} error={submitted && !countOk ? t('admin.vocabulary.ai.countRange', { min: 1, max: 30 }) : undefined} onChange={(e) => setCount(e.target.value)} />
            {!stationId && <Select label={t('admin.vocabulary.form.level')} value={level} options={[{ value: '', label: t('admin.vocabulary.aiWords.anyLevel') }, ...ADMIN_LEVELS.map((l) => ({ value: l, label: t(`admin.vocabulary.level.${l}`) }))]} onChange={(e) => setLevel(e.target.value)} />}
          </div>
          <Textarea label={t('admin.vocabulary.aiWords.notes')} hint={t('admin.vocabulary.aiWords.notesHint')} rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div>
            <Button type="submit" loading={generate.isPending} disabled={save.isPending}>
              {t(rows.length ? 'admin.vocabulary.ai.regenerate' : 'admin.vocabulary.ai.generate')}
            </Button>
            {rows.length > 0 && <p className="adm-note">{t('admin.vocabulary.ai.regenerateHint')}</p>}
          </div>
        </form>
        <div aria-live="polite" className="adm-note">
          {generate.isPending && t('admin.vocabulary.ai.generating')}
          {!generate.isPending && meta && t('admin.vocabulary.ai.generated', { count: rows.length, requested: meta.requested })}
        </div>
        {generate.isError && <AiErrorAlert error={generate.error} />}
        {!generate.isPending && meta && rows.length === 0 && <p className="adm-note">{t('admin.vocabulary.ai.noDrafts')}</p>}
        <FormAlert message={failed ? t('admin.vocabulary.form.failed') : null} />
        <div aria-live="polite">
          {result && <p>{t('admin.vocabulary.aiWords.result', { created: result.created, skipped: result.skipped })}</p>}
        </div>
        {rows.map((r, i) => {
          const settled = r.state !== 'draft'
          return (
            <fieldset key={r.key} className="av-draft" disabled={settled || save.isPending}>
              <legend>{t('admin.vocabulary.aiWords.draftN', { n: i + 1, word: r.word })}</legend>
              <Checkbox label={t('admin.vocabulary.ai.include')} checked={r.include} onChange={(e) => patch(r.key, { include: e.target.checked })} />
              {r.duplicate_of && (
                <Alert tone="warning" role="none">
                  {t('admin.vocabulary.aiWords.duplicate', { word: r.duplicate_of.word, pos: r.duplicate_of.part_of_speech, topic: r.duplicate_of.topic })}
                </Alert>
              )}
              {r.state === 'saved' && (
                <p className="av-draft__saved">
                  <Check size={16} aria-hidden="true" /> {t('admin.vocabulary.aiWords.saved')}
                </p>
              )}
              {r.state === 'skipped' && <p className="field__error">{r.note || t('admin.vocabulary.aiWords.skipped')}</p>}
              <div className="av-draft__grid">
                <TextField label={t('admin.vocabulary.form.word')} maxLength={120} value={r.word} error={r.errors.word} onChange={(e) => edit(r, 'word', { word: e.target.value })} />
                <TextField label={t('admin.vocabulary.form.pos')} maxLength={24} value={r.part_of_speech} error={r.errors.part_of_speech} onChange={(e) => edit(r, 'part_of_speech', { part_of_speech: e.target.value })} />
                <TextField label={t('admin.vocabulary.form.ipa')} maxLength={80} value={r.ipa_uk} error={r.errors.ipa_uk} onChange={(e) => edit(r, 'ipa_uk', { ipa_uk: e.target.value })} />
                {!stationId && <Select label={t('admin.vocabulary.form.level')} value={r.level ?? 'Basic'} error={r.errors.level} options={ADMIN_LEVELS.map((l) => ({ value: l, label: t(`admin.vocabulary.level.${l}`) }))} onChange={(e) => edit(r, 'level', { level: e.target.value as AdminLevelName })} />}
              </div>
              <TextField label={t('admin.vocabulary.form.meaning')} maxLength={1000} value={r.vietnamese_meaning} error={r.errors.vietnamese_meaning} onChange={(e) => edit(r, 'vietnamese_meaning', { vietnamese_meaning: e.target.value })} />
              <TextField label={t('admin.vocabulary.form.definition')} maxLength={1000} value={r.english_definition} error={r.errors.english_definition} onChange={(e) => edit(r, 'english_definition', { english_definition: e.target.value })} />
              <div className="av-examples">
                <p className="av-examples__title">{t('admin.vocabulary.form.examples')}</p>
                {r.errors.examples && (
                  <p className="field__error" role="alert">
                    {r.errors.examples}
                  </p>
                )}
                {r.examples.map((text, j) => (
                  <div className="av-examples__row" key={j}>
                    <TextField label={t('admin.vocabulary.form.exampleN', { n: j + 1 })} maxLength={300} value={text} onChange={(e) => edit(r, 'examples', { examples: r.examples.map((x, k) => (k === j ? e.target.value : x)) })} />
                    <Button variant="ghost" size="sm" iconOnly aria-label={t('admin.vocabulary.form.removeExample', { n: j + 1 })} disabled={r.examples.length === 1} onClick={() => patch(r.key, { examples: r.examples.filter((_, k) => k !== j) })}>
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <div>
                  <Button variant="secondary" size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} disabled={r.examples.length >= MAX_EXAMPLES} onClick={() => patch(r.key, { examples: [...r.examples, ''] })}>
                    {t('admin.vocabulary.form.addExample')}
                  </Button>
                </div>
              </div>
            </fieldset>
          )
        })}
      </div>
      {guard.node}
    </Modal>
  )
}
