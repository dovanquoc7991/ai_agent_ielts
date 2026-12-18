import { useState, type FormEvent } from 'react'
import {
  SPELL_POOL_ACCENTS,
  SPELL_POOL_KINDS,
  createAdminSpellPoolEntry,
  updateAdminSpellPoolEntry,
  type AdminSpellPoolBody,
  type AdminSpellPoolEntry,
  type SpellPoolKind,
} from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Checkbox, Select, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import { NAME_KINDS, checkValue, previewFor } from './spellPoolRules'
import './adminVocab.css'

const DEFAULT_ORIGIN = 'Project original'

/** Add a spelling item, or change one: every field the API accepts, a hint per category and a preview of the item. */
export function SpellPoolModal({ entry, onClose }: { entry: AdminSpellPoolEntry | null; onClose: () => void }) {
  const { t } = useT()
  const [v, setV] = useState({
    category: (entry?.category ?? 'NAME') as SpellPoolKind,
    value: entry?.value ?? '',
    difficulty: String(entry?.difficulty ?? 1),
    nameKind: entry?.locale_tags.find((x) => x === 'first' || x === 'surname') ?? 'first',
    spoken_hint: entry?.spoken_hint ?? '',
    source: entry?.source ?? DEFAULT_ORIGIN,
    licence: entry?.licence ?? DEFAULT_ORIGIN,
  })
  const [accents, setAccents] = useState<string[]>(entry ? entry.locale_tags.filter((x) => (SPELL_POOL_ACCENTS as readonly string[]).includes(x)) : [...SPELL_POOL_ACCENTS])
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useAdminMutation((body: AdminSpellPoolBody) => (entry ? updateAdminSpellPoolEntry(entry.id, body) : createAdminSpellPoolEntry(body)), {
    success: t(entry ? 'admin.spelling.form.saved' : 'admin.spelling.form.added'),
    onSuccess: onClose,
    onError: (error) => {
      const f = fieldErrors(error)
      setServer(f)
      setFailed(Object.keys(f).length === 0)
    },
  })

  const set = (k: keyof typeof v, value: string) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value }))
  }
  const required = t('admin.spelling.form.required')
  const problem = checkValue(v.category, v.value)
  const valueError = submitted && problem ? t(problem === 'required' ? 'admin.spelling.form.required' : `admin.spelling.form.invalid.${problem === 'host' ? 'EMAIL_HOST' : v.category}`) : server.value
  const tagsServer = Object.entries(server).find(([k, m]) => k.startsWith('locale_tags') && m)?.[1]
  const tagsError = submitted && accents.length === 0 ? t('admin.spelling.form.accentsRequired') : tagsServer
  const errors = {
    source: submitted && !v.source.trim() ? required : server.source,
    licence: submitted && !v.licence.trim() ? required : server.licence,
  }
  const preview = previewFor(v.category, v.value)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    setServer({})
    if (problem || accents.length === 0 || !v.source.trim() || !v.licence.trim()) return
    save.mutate({
      category: v.category,
      value: v.value.trim(),
      locale_tags: [...SPELL_POOL_ACCENTS.filter((a) => accents.includes(a)), ...(v.category === 'NAME' ? [v.nameKind] : [])],
      difficulty: Number(v.difficulty),
      spoken_hint: v.spoken_hint.trim() || null,
      source: v.source.trim(),
      licence: v.licence.trim(),
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(entry ? 'admin.spelling.form.editTitle' : 'admin.spelling.form.addTitle')}
      size="lg"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="spell-pool-form" loading={save.isPending} disabled={save.throttle.locked}>
            {t('admin.spelling.form.save')}
          </Button>
        </>
      }
    >
      <form id="spell-pool-form" className="av-form" onSubmit={submit} noValidate>
        <FormAlert message={failed ? t('admin.spelling.form.failed') : null} />
        <div className="adm-grid2">
          <Select label={t('admin.spelling.form.category')} value={v.category} error={server.category} options={SPELL_POOL_KINDS.map((k) => ({ value: k, label: t(`admin.spelling.kind.${k}`) }))} onChange={(e) => set('category', e.target.value)} />
          <Select label={t('admin.spelling.form.difficulty')} value={v.difficulty} error={server.difficulty} options={([1, 2, 3, 4, 5] as const).map((n) => ({ value: String(n), label: t(`admin.spelling.difficulty.d${n}`) }))} onChange={(e) => set('difficulty', e.target.value)} />
        </div>
        <TextField label={t('admin.spelling.form.value')} required maxLength={120} hint={t(`admin.spelling.help.${v.category}`)} value={v.value} error={valueError} onChange={(e) => set('value', e.target.value)} />
        {v.category === 'NAME' && (
          <Select label={t('admin.spelling.form.nameKind')} value={v.nameKind} options={NAME_KINDS.map((k) => ({ value: k, label: t(`admin.spelling.nameKind.${k}`) }))} onChange={(e) => set('nameKind', e.target.value)} />
        )}
        <fieldset className="av-examples" aria-describedby={tagsError ? 'sp-accents-error' : undefined}>
          <legend>{t('admin.spelling.form.accents')}</legend>
          <p className="adm-note">{t('admin.spelling.form.accentsHint')}</p>
          {tagsError && (
            <p id="sp-accents-error" className="field__error" role="alert">
              {tagsError}
            </p>
          )}
          <div className="adm-actions">
            {SPELL_POOL_ACCENTS.map((a) => (
              <Checkbox key={a} label={a} checked={accents.includes(a)} onChange={(e) => setAccents(e.target.checked ? [...accents, a] : accents.filter((x) => x !== a))} />
            ))}
          </div>
        </fieldset>
        <TextField label={t('admin.spelling.form.spokenHint')} maxLength={120} hint={t('admin.spelling.form.spokenHintHelp')} value={v.spoken_hint} error={server.spoken_hint} onChange={(e) => set('spoken_hint', e.target.value)} />
        <div className="adm-grid2">
          <TextField label={t('admin.spelling.form.source')} required maxLength={160} value={v.source} error={errors.source} onChange={(e) => set('source', e.target.value)} />
          <TextField label={t('admin.spelling.form.licence')} required maxLength={80} value={v.licence} error={errors.licence} onChange={(e) => set('licence', e.target.value)} />
        </div>
        <section className="sp-preview" aria-live="polite" aria-labelledby="sp-preview-title">
          <h3 id="sp-preview-title" className="av-examples__title">
            {t('admin.spelling.preview.title')}
          </h3>
          {preview ? (
            <dl className="sp-preview__list">
              {preview.lines.map((l) => (
                <div key={l.key}>
                  <dt>{t(`admin.spelling.preview.${l.key}`)}</dt>
                  <dd>{l.text}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="adm-note">{t('admin.spelling.preview.empty')}</p>
          )}
          <p className="adm-note">{t('admin.spelling.preview.note')}</p>
        </section>
      </form>
    </Modal>
  )
}
