import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  CEFR_LEVELS,
  createAdminVocabWord,
  getAdminVocabWord,
  isApiError,
  listAdminVocabTopics,
  setAdminVocabWordStatus,
  updateAdminVocabWord,
  type AdminWord,
  type WordStatus,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Checkbox, Select, TextField, Textarea } from '../../../components/ui/fields'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { moveItem } from '../reorder'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, useUnsavedChangesGuard } from '../ui'
import { TagListField, VocabAdminNav, VocabStatusBadge } from './VocabAdminShared'
import {
  BAND_VALUES,
  MAX_SENSES,
  emptySense,
  emptyWord,
  statusActions,
  toBody,
  validateWord,
  wordToValues,
  type SenseValues,
  type WordValues,
} from './wordForm'
import '../../../pages/pages.css'

function WordEditor({ word }: { word: AdminWord | null }) {
  const { t } = useT()
  const navigate = useNavigate()
  const initial = useMemo(() => (word ? wordToValues(word) : emptyWord()), [word])
  const [v, setV] = useState<WordValues>(initial)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [duplicateId, setDuplicateId] = useState<string | null>(null)
  const [publishErrors, setPublishErrors] = useState<Record<string, string>>({})
  const topics = useQuery({ queryKey: adminKeys.list('vocab-topics', {}), queryFn: ({ signal }) => listAdminVocabTopics(signal) })
  // Sense uids are generated per load, so compare on the data that is sent.
  const dirty = JSON.stringify(toBody(v)) !== JSON.stringify(toBody(initial))
  const guard = useUnsavedChangesGuard(dirty)

  const set = <K extends keyof WordValues>(k: K, val: WordValues[K]) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: val }))
  }
  const setSense = (uid: string, patch: Partial<SenseValues>) =>
    setV((cur) => ({ ...cur, senses: cur.senses.map((s) => (s.uid === uid ? { ...s, ...patch } : s)) }))

  const local = submitted ? validateWord(v) : {}
  const err = (path: string): string | undefined => {
    const l = local[path]
    return l ? t(l.key, l.vars) : server[path] || publishErrors[path] || undefined
  }

  const save = useAdminMutation((body: ReturnType<typeof toBody>) => (word ? updateAdminVocabWord(word.id, body) : createAdminVocabWord(body)), {
    success: word ? t('admin.vocabulary.editor.saved') : t('admin.vocabulary.editor.created'),
    onSuccess: (saved) => {
      if (!word) {
        guard.allowNext()
        navigate(`/admin/vocabulary/words/${saved.id}`, { replace: true })
      }
    },
    onError: (error) => {
      setServer(fieldErrors(error))
      if (isApiError(error) && error.reason === 'duplicate_word') {
        const id = (error.data as { id?: unknown } | null | undefined)?.id
        setDuplicateId(typeof id === 'string' ? id : '')
      } else if (isApiError(error) && error.status === 422) setFormError(t('admin.vocabulary.editor.invalid'))
      else setFormError(t('admin.vocabulary.editor.failed'))
    },
  })

  const changeStatus = useAdminMutation((to: WordStatus) => setAdminVocabWordStatus(word?.id ?? '', to), {
    success: (_, to) => t('admin.vocabulary.status.changed', { status: t(`admin.vocabulary.status.${to}` as const) }),
    onError: (error) => {
      if (isApiError(error) && error.reason === 'word_not_publishable') {
        setPublishErrors(fieldErrors(error))
        setFormError(t('admin.vocabulary.status.notPublishable'))
      } else if (isApiError(error) && error.reason === 'invalid_transition') setFormError(t('admin.vocabulary.status.invalidTransition'))
      else setFormError(t('admin.vocabulary.status.failed'))
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    setDuplicateId(null)
    setPublishErrors({})
    if (Object.keys(validateWord(v)).length > 0) return
    save.mutate(toBody(v))
  }

  const toggleTopic = (slug: string, on: boolean) => set('topics', on ? [...v.topics, slug] : v.topics.filter((x) => x !== slug))
  const publishList = Object.entries(publishErrors)

  return (
    <form onSubmit={submit} noValidate className="stack">
      {guard.node}
      <AdminSeo title={word ? word.headword : t('admin.vocabulary.editor.newTitle')} />
      <AdminPageHeader
        title={word ? word.headword : t('admin.vocabulary.editor.newTitle')}
        breadcrumb={[{ label: t('admin.vocabulary.title'), to: '/admin/vocabulary' }, { label: word ? word.headword : t('admin.vocabulary.editor.newTitle') }]}
      />
      <FormAlert message={formError} />
      {duplicateId !== null && (
        <Alert tone="warning">
          {t('admin.vocabulary.editor.duplicate')}{' '}
          {duplicateId && <Link to={`/admin/vocabulary/words/${duplicateId}`}>{t('admin.vocabulary.editor.duplicateLink')}</Link>}
        </Alert>
      )}
      {publishList.length > 0 && (
        <Alert tone="error" title={t('admin.vocabulary.status.notPublishableTitle')}>
          <ul className="vocab-report__list">
            {publishList.map(([path, message]) => (
              <li key={path}>
                <code>{path}</code>: {message}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {word && (
        <Card padding="lg">
          <div className="adm-actions">
            <span>{t('admin.vocabulary.status.label')}</span>
            <VocabStatusBadge status={word.status} />
            {statusActions(word.status).map((a) => (
              <Button
                key={a.to}
                variant={a.primary ? 'primary' : 'secondary'}
                disabled={dirty || changeStatus.throttle.locked}
                loading={changeStatus.isPending && changeStatus.variables === a.to}
                onClick={() => {
                  setFormError(null)
                  setPublishErrors({})
                  changeStatus.mutate(a.to)
                }}
              >
                {t(a.labelKey)}
              </Button>
            ))}
          </div>
          {dirty && <p className="adm-note">{t('admin.vocabulary.status.saveFirst')}</p>}
        </Card>
      )}

      <Card padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('admin.vocabulary.editor.basics')}</legend>
          <div className="adm-grid2">
            <TextField label={t('admin.vocabulary.editor.headword')} required maxLength={120} value={v.headword} error={err('headword')} onChange={(e) => set('headword', e.target.value)} />
            <TextField label={t('admin.vocabulary.editor.pos')} required maxLength={40} value={v.pos} error={err('pos')} hint={t('admin.vocabulary.editor.posHint')} onChange={(e) => set('pos', e.target.value)} />
            <TextField label={t('admin.vocabulary.editor.ipaUk')} maxLength={80} value={v.ipa_uk} error={err('ipa_uk')} onChange={(e) => set('ipa_uk', e.target.value)} />
            <TextField label={t('admin.vocabulary.editor.ipaUs')} maxLength={80} value={v.ipa_us} error={err('ipa_us')} onChange={(e) => set('ipa_us', e.target.value)} />
            <Select
              label={t('admin.vocabulary.editor.cefr')}
              value={v.cefr}
              placeholder={t('admin.vocabulary.editor.none')}
              error={err('cefr')}
              options={[{ value: '', label: t('admin.vocabulary.editor.none') }, ...CEFR_LEVELS.map((l) => ({ value: l, label: l }))]}
              onChange={(e) => set('cefr', e.target.value as WordValues['cefr'])}
            />
            <div className="adm-grid2">
              <Select label={t('admin.vocabulary.editor.bandMin')} value={v.band_min} error={err('band_min')} placeholder={t('admin.vocabulary.editor.none')} options={[{ value: '', label: t('admin.vocabulary.editor.none') }, ...BAND_VALUES.map((b) => ({ value: b, label: b }))]} onChange={(e) => set('band_min', e.target.value)} />
              <Select label={t('admin.vocabulary.editor.bandMax')} value={v.band_max} error={err('band_max')} placeholder={t('admin.vocabulary.editor.none')} options={[{ value: '', label: t('admin.vocabulary.editor.none') }, ...BAND_VALUES.map((b) => ({ value: b, label: b }))]} onChange={(e) => set('band_max', e.target.value)} />
            </div>
          </div>
        </fieldset>
      </Card>

      <Card padding="lg">
        <fieldset className="adm-fieldset" aria-describedby={err('topics') ? 'vocab-topics-error' : undefined}>
          <legend>{t('admin.vocabulary.editor.topics')}</legend>
          {topics.isPending ? (
            <Skeleton variant="text" lines={2} />
          ) : topics.isError ? (
            <ErrorState variant="inline" onRetry={() => void topics.refetch()} retryLabel={t('common.tryAgain')} />
          ) : topics.data.length === 0 ? (
            <p className="adm-note">
              {t('admin.vocabulary.editor.noTopics')} <Link to="/admin/vocabulary/topics">{t('admin.vocabulary.nav.topics')}</Link>
            </p>
          ) : (
            <div className="vocab-topics">
              {topics.data.map((tp) => (
                <Checkbox key={tp.slug} label={tp.name_en} checked={v.topics.includes(tp.slug)} onChange={(e) => toggleTopic(tp.slug, e.target.checked)} />
              ))}
            </div>
          )}
          {err('topics') && (
            <p id="vocab-topics-error" className="field__error" role="alert">
              {err('topics')}
            </p>
          )}
        </fieldset>
      </Card>

      <section className="stack" aria-labelledby="vocab-senses-h">
        <h2 id="vocab-senses-h">{t('admin.vocabulary.editor.senses')}</h2>
        {err('senses') && (
          <p className="field__error" role="alert">
            {err('senses')}
          </p>
        )}
        <ol className="adm-rows">
          {v.senses.map((s, i) => (
            <li key={s.uid}>
              <Card padding="lg" className="vocab-sense">
                <div className="vocab-sense__bar">
                  <h3>{t('admin.vocabulary.editor.senseN', { n: i + 1 })}</h3>
                  <div className="adm-actions">
                    <Button variant="ghost" size="sm" iconOnly aria-label={t('admin.vocabulary.editor.moveUp', { n: i + 1 })} disabled={i === 0} onClick={() => set('senses', moveItem(v.senses, i, i - 1))}>
                      <ArrowUp size={16} aria-hidden="true" />
                    </Button>
                    <Button variant="ghost" size="sm" iconOnly aria-label={t('admin.vocabulary.editor.moveDown', { n: i + 1 })} disabled={i === v.senses.length - 1} onClick={() => set('senses', moveItem(v.senses, i, i + 1))}>
                      <ArrowDown size={16} aria-hidden="true" />
                    </Button>
                    <Button variant="ghost" size="sm" leftIcon={<Trash2 size={16} aria-hidden="true" />} onClick={() => set('senses', v.senses.filter((x) => x.uid !== s.uid))}>
                      {t('admin.vocabulary.editor.removeSense', { n: i + 1 })}
                    </Button>
                  </div>
                </div>
                <Textarea label={t('admin.vocabulary.editor.definitionEn')} required rows={2} maxLength={500} value={s.definition_en} error={err(`senses.${i}.definition_en`)} onChange={(e) => setSense(s.uid, { definition_en: e.target.value })} />
                <Textarea label={t('admin.vocabulary.editor.meaningVi')} required rows={2} maxLength={500} value={s.meaning_vi} error={err(`senses.${i}.meaning_vi`)} onChange={(e) => setSense(s.uid, { meaning_vi: e.target.value })} />
                <div className="adm-grid2">
                  <Textarea label={t('admin.vocabulary.editor.exampleEn')} rows={2} maxLength={300} value={s.example_en} error={err(`senses.${i}.example_en`)} onChange={(e) => setSense(s.uid, { example_en: e.target.value })} />
                  <Textarea label={t('admin.vocabulary.editor.exampleVi')} rows={2} maxLength={300} value={s.example_vi} error={err(`senses.${i}.example_vi`)} onChange={(e) => setSense(s.uid, { example_vi: e.target.value })} />
                </div>
                <TagListField label={t('admin.vocabulary.editor.collocations')} value={s.collocations} error={err(`senses.${i}.collocations`)} onChange={(next) => setSense(s.uid, { collocations: next })} />
                <TagListField label={t('admin.vocabulary.editor.synonyms')} value={s.synonyms} error={err(`senses.${i}.synonyms`)} onChange={(next) => setSense(s.uid, { synonyms: next })} />
                <TagListField label={t('admin.vocabulary.editor.antonyms')} value={s.antonyms} error={err(`senses.${i}.antonyms`)} onChange={(next) => setSense(s.uid, { antonyms: next })} />
              </Card>
            </li>
          ))}
        </ol>
        <div>
          <Button variant="secondary" leftIcon={<Plus size={18} aria-hidden="true" />} disabled={v.senses.length >= MAX_SENSES} onClick={() => set('senses', [...v.senses, emptySense()])}>
            {t('admin.vocabulary.editor.addSense')}
          </Button>
        </div>
      </section>

      <Card padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('admin.vocabulary.editor.notes')}</legend>
          <div className="adm-grid2">
            <Textarea label={t('admin.vocabulary.editor.usageNoteEn')} rows={3} maxLength={300} value={v.usage_note_en} error={err('usage_note_en')} onChange={(e) => set('usage_note_en', e.target.value)} />
            <Textarea label={t('admin.vocabulary.editor.usageNoteVi')} rows={3} maxLength={300} value={v.usage_note_vi} error={err('usage_note_vi')} onChange={(e) => set('usage_note_vi', e.target.value)} />
          </div>
        </fieldset>
      </Card>

      <Card padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('admin.vocabulary.editor.provenance')}</legend>
          <div className="adm-grid2">
            <TextField label={t('admin.vocabulary.editor.source')} required maxLength={160} value={v.source} error={err('source')} onChange={(e) => set('source', e.target.value)} />
            <TextField label={t('admin.vocabulary.editor.licence')} required maxLength={80} value={v.licence} error={err('licence')} onChange={(e) => set('licence', e.target.value)} />
          </div>
        </fieldset>
      </Card>

      <div className="adm-sticky-bar">
        <Button type="submit" loading={save.isPending} disabled={save.throttle.locked}>
          {t('admin.vocabulary.editor.save')}
        </Button>
        <Button variant="secondary" to="/admin/vocabulary">
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}

export default function AdminWordEditorPage() {
  const { id } = useParams()
  const { t } = useT()
  const query = useQuery({
    queryKey: adminKeys.detail('vocab-words', id ?? 'new'),
    queryFn: ({ signal }) => getAdminVocabWord(id ?? '', signal),
    enabled: Boolean(id),
  })
  if (!id) return <WordEditorShell word={null} />
  if (query.isPending) return <Skeleton variant="card" height={320} />
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <ErrorState
        variant={notFound ? '404' : 'inline'}
        title={notFound ? t('admin.vocabulary.editor.notFound') : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={t('common.tryAgain')}
        actions={<Link to="/admin/vocabulary">{t('admin.vocabulary.editor.backToList')}</Link>}
      />
    )
  }
  // Remount after every save so the form starts from the saved data.
  return <WordEditorShell key={`${query.data.id}-${query.data.updated_at}-${query.data.status}`} word={query.data} />
}

function WordEditorShell({ word }: { word: AdminWord | null }) {
  return (
    <div className="stack">
      <VocabAdminNav />
      <WordEditor word={word} />
    </div>
  )
}
