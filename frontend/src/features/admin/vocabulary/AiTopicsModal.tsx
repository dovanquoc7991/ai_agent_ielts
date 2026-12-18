import { useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { createAdminVocabTopic, draftAdminVocabTopics, isApiError, type AiDraftMeta } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Checkbox, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AiErrorAlert, AiNotice, useCloseGuard } from './aiDraft'
import { SLUG_PATTERN } from './TopicFormModal'
import './adminVocab.css'

interface Row {
  key: number
  include: boolean
  slug: string
  name: string
  name_vi: string
  saved: boolean
  /** Field errors, or `_` for a message about the whole row. */
  errors: Record<string, string>
}

/** Suggest topics with AI: a theme in, editable drafts out; only the ticked ones are created, one by one. */
export function AiTopicsModal({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const [theme, setTheme] = useState('')
  const [count, setCount] = useState('5')
  const [submitted, setSubmitted] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [meta, setMeta] = useState<AiDraftMeta | null>(null)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<{ ok: number; failed: number } | null>(null)
  const next = useRef(0)
  const generate = useMutation({
    mutationFn: draftAdminVocabTopics,
    onSuccess: (data) => {
      setMeta(data)
      setResult(null)
      setRows(data.drafts.map((d) => ({ ...d, key: next.current++, include: true, saved: false, errors: {} })))
    },
  })
  const create = useAdminMutation(createAdminVocabTopic, { onError: () => {} })
  const dirty = rows.some((r) => !r.saved)
  const guard = useCloseGuard(dirty, onClose)

  const n = Number(count)
  const countOk = Number.isInteger(n) && n >= 1 && n <= 10
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (!theme.trim() || !countOk) return
    generate.mutate({ theme: theme.trim(), count: n })
  }
  const patch = (key: number, p: Partial<Row>) => setRows((cur) => cur.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const edit = (r: Row, field: 'slug' | 'name' | 'name_vi', value: string) => patch(r.key, { [field]: value, errors: { ...r.errors, [field]: '', _: '' } })

  const required = t('admin.vocabulary.form.required')
  const selected = rows.filter((r) => r.include && !r.saved)
  const save = async () => {
    const problems = new Map<number, Record<string, string>>()
    for (const r of selected) {
      const e: Record<string, string> = {}
      if (!r.name.trim()) e.name = required
      if (!r.name_vi.trim()) e.name_vi = required
      if (!r.slug.trim()) e.slug = required
      else if (!SLUG_PATTERN.test(r.slug.trim())) e.slug = t('admin.vocabulary.topicForm.slugInvalid')
      if (Object.keys(e).length) problems.set(r.key, e)
    }
    if (problems.size) {
      setRows((cur) => cur.map((r) => (problems.has(r.key) ? { ...r, errors: problems.get(r.key)! } : r)))
      return
    }
    setSaving(true)
    let ok = 0
    let failed = 0
    for (const r of selected) {
      try {
        await create.mutateAsync({ slug: r.slug.trim(), name: r.name.trim(), name_vi: r.name_vi.trim() })
        ok++
        patch(r.key, { saved: true, include: false, errors: {} })
      } catch (error) {
        failed++
        const f = fieldErrors(error)
        patch(r.key, { errors: Object.keys(f).length ? f : { _: isApiError(error) && error.status === 422 && error.message ? error.message : t('admin.vocabulary.ai.rowFailed') } })
      }
    }
    setSaving(false)
    setResult({ ok, failed })
  }

  return (
    <Modal
      open
      onClose={guard.request}
      title={t('admin.vocabulary.aiTopics.title')}
      size="lg"
      dismissible={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={guard.request} disabled={saving}>
            {t('common.close')}
          </Button>
          {rows.length > 0 && (
            <Button loading={saving} disabled={selected.length === 0 || create.throttle.locked} onClick={() => void save()}>
              {t('admin.vocabulary.ai.saveSelected', { count: selected.length })}
            </Button>
          )}
        </>
      }
    >
      <div className="av-form">
        <AiNotice />
        <form className="av-form" onSubmit={submit} noValidate>
          <div className="adm-grid2">
            <TextField label={t('admin.vocabulary.aiTopics.theme')} required maxLength={200} hint={t('admin.vocabulary.aiTopics.themeHint')} value={theme} error={submitted && !theme.trim() ? required : undefined} onChange={(e) => setTheme(e.target.value)} />
            <TextField label={t('admin.vocabulary.ai.count')} type="number" min={1} max={10} required value={count} error={submitted && !countOk ? t('admin.vocabulary.ai.countRange', { min: 1, max: 10 }) : undefined} onChange={(e) => setCount(e.target.value)} />
          </div>
          <div>
            <Button type="submit" loading={generate.isPending}>
              {t(rows.length ? 'admin.vocabulary.ai.regenerate' : 'admin.vocabulary.ai.generate')}
            </Button>
          </div>
        </form>
        <div aria-live="polite" className="adm-note">
          {generate.isPending && t('admin.vocabulary.ai.generating')}
          {!generate.isPending && meta && t('admin.vocabulary.ai.generated', { count: rows.length, requested: meta.requested })}
        </div>
        {generate.isError && <AiErrorAlert error={generate.error} />}
        {!generate.isPending && meta && rows.length === 0 && <p className="adm-note">{t('admin.vocabulary.ai.noDrafts')}</p>}
        {rows.map((r, i) => (
          <fieldset key={r.key} className="av-draft" disabled={saving || r.saved}>
            <legend>{t('admin.vocabulary.aiTopics.draftN', { n: i + 1 })}</legend>
            <Checkbox label={t('admin.vocabulary.ai.include')} checked={r.include} onChange={(e) => patch(r.key, { include: e.target.checked })} />
            <div className="av-draft__grid">
              <TextField label={t('admin.vocabulary.topicForm.name')} maxLength={80} value={r.name} error={r.errors.name} onChange={(e) => edit(r, 'name', e.target.value)} />
              <TextField label={t('admin.vocabulary.topicForm.nameVi')} maxLength={80} value={r.name_vi} error={r.errors.name_vi} onChange={(e) => edit(r, 'name_vi', e.target.value)} />
              <TextField label={t('admin.vocabulary.topicForm.slug')} maxLength={60} value={r.slug} error={r.errors.slug} onChange={(e) => edit(r, 'slug', e.target.value)} />
            </div>
            {r.errors._ && (
              <p className="field__error" role="alert">
                {r.errors._}
              </p>
            )}
            {r.saved && (
              <p className="av-draft__saved">
                <Check size={16} aria-hidden="true" /> {t('admin.vocabulary.aiTopics.saved')}
              </p>
            )}
          </fieldset>
        ))}
        <div aria-live="polite">{result && <p>{t('admin.vocabulary.aiTopics.result', { ok: result.ok, failed: result.failed })}</p>}</div>
      </div>
      {guard.node}
    </Modal>
  )
}
