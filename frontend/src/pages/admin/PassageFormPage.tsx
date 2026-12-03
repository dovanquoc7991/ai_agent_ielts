import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import {
  archiveAdminPassage,
  createAdminPassage,
  deleteAdminPassage,
  getAdminPassage,
  isApiError,
  restoreAdminPassage,
  updateAdminPassage,
  type AdminPassage,
  type ExamModule,
  type PassageBody,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { TinyEditor } from '../../components/ui/TinyEditor'
import { Select, TextField, Textarea } from '../../components/ui/fields'
import { FormErrorSummary } from '../../components/ui/FormErrorSummary'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, formatDateTime, useUnsavedChangesGuard } from '../../features/admin/ui'
import { AuthorizedMedia } from '../../features/exams/AuthorizedMedia'
import { LIMITS, MODULES, PASSAGE_SKILLS } from '../../features/exams/families'
import { MODULE_KEY, SKILL_KEY, enumOptions } from '../../features/exams/labels'
import { MediaSelect } from '../../features/exams/MediaSelect'
import { latestRevisionId, useErrorText } from '../../features/exams/bankErrors'
import { ContentStatusBadge, LoadError, OriginFields, RevisionBadges } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

interface Values {
  skill: 'READING' | 'LISTENING'
  module: ExamModule
  title: string
  body: string
  audioId: string
  transcript: string
  status: 'DRAFT' | 'READY'
  source: string
  confirm: boolean
}

const emptyValues = (): Values => ({
  skill: 'READING',
  module: 'BOTH',
  title: '',
  body: '',
  audioId: '',
  transcript: '',
  status: 'DRAFT',
  source: '',
  confirm: false,
})

const fromPassage = (p: AdminPassage): Values => ({
  skill: p.skill === 'LISTENING' ? 'LISTENING' : 'READING',
  module: p.module,
  title: p.title,
  body: p.body ?? '',
  audioId: p.audio?.id ?? '',
  transcript: p.transcript ?? '',
  status: p.status === 'READY' ? 'READY' : 'DRAFT',
  source: p.source ?? '',
  // A frozen row is saved as a new revision, which never inherits the confirmation.
  confirm: p.is_frozen ? false : p.original_content_confirmed_at !== null,
})

function toBody(v: Values): PassageBody {
  const base: PassageBody = {
    skill: v.skill,
    module: v.module,
    title: v.title.trim(),
    status: v.status,
    source: v.source.trim() === '' ? null : v.source.trim(),
    confirm_original: v.confirm,
  }
  return v.skill === 'READING'
    ? { ...base, body: v.body }
    : { ...base, audio_asset_id: v.audioId === '' ? null : v.audioId, transcript: v.transcript.trim() === '' ? null : v.transcript }
}

const FIELD_ORDER = ['title', 'body', 'audio_asset_id', 'source']
const FIELD_IDS: Record<string, string> = { title: 'psg-title', body: 'psg-body', audio_asset_id: 'psg-audio', source: 'psg-origin-source' }

function PassageForm({ passage }: { passage: AdminPassage | null }) {
  const { t } = useT()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const initial = useMemo(() => (passage ? fromPassage(passage) : emptyValues()), [passage])
  const [values, setValues] = useState<Values>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [newer, setNewer] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const summaryRef = useRef<HTMLDivElement>(null)

  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  const guard = useUnsavedChangesGuard(dirty)
  const frozen = passage?.is_frozen ?? false
  const reading = values.skill === 'READING'

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setErrors((e) => ({ ...e, [key]: '' }))
    setValues((v) => ({ ...v, [key]: value }))
  }

  const clientErrors = useMemo(() => {
    const out: Record<string, string> = {}
    if (values.title.trim() === '') out.title = t('bank.errors.titleRequired')
    else if (values.title.trim().length > LIMITS.title) out.title = t('bank.errors.maxChars', { max: LIMITS.title })
    if (values.status === 'READY') {
      if (reading && values.body.trim() === '') out.body = t('bank.passage.bodyRequiredReady')
      if (!reading && values.audioId === '') out.audio_asset_id = t('bank.passage.audioRequiredReady')
    }
    return out
  }, [values, reading, t])
  const shown = { ...(submitted ? clientErrors : {}), ...Object.fromEntries(Object.entries(errors).filter(([, m]) => m)) }

  const save = useAdminMutation(
    (body: PassageBody) => (passage ? updateAdminPassage(passage.id, body) : createAdminPassage(body)),
    {
      success: (res) => (res.meta?.revised ? t('bank.passage.revisionCreated', { n: res.data.revision }) : t('bank.passage.saved')),
      onSuccess: (res) => {
        if (!passage || res.meta?.revised) {
          guard.allowNext()
          navigate(`/admin/question-bank/passages/${res.data.id}`, { replace: true })
        }
      },
      onError: (err) => {
        setErrors(fieldErrors(err))
        setNewer(latestRevisionId(err))
        if (isApiError(err) && (err.status === 409 || err.status === 422)) setFormError(errorText(err))
      },
    },
  )
  const toggleArchive = useAdminMutation(
    () => (passage?.status === 'ARCHIVED' ? restoreAdminPassage(passage.id) : archiveAdminPassage(passage?.id ?? '')),
    { success: passage?.status === 'ARCHIVED' ? t('bank.list.restored') : t('bank.list.archived') },
  )
  const remove = useAdminMutation(() => deleteAdminPassage(passage?.id ?? ''), {
    success: t('bank.passage.deleted'),
    onSuccess: () => {
      guard.allowNext()
      navigate('/admin/question-bank')
    },
    onError: (err) => {
      setConfirmDelete(false)
      setFormError(errorText(err))
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    setNewer(null)
    const found = Object.keys(clientErrors)
    if (found.length > 0) {
      if (found.length > 1) summaryRef.current?.focus()
      else document.getElementById(FIELD_IDS[found[0]])?.focus()
      return
    }
    save.mutate(toBody(values))
  }

  const summary = FIELD_ORDER.filter((k) => shown[k]).map((k) => ({ fieldId: FIELD_IDS[k], message: shown[k] }))
  const title = passage ? t('bank.passage.editTitle', { title: passage.title }) : t('bank.passage.createTitle')
  return (
    <form onSubmit={submit} noValidate className="stack">
      {guard.node}
      <AdminSeo title={title} />
      <AdminPageHeader
        title={title}
        breadcrumb={[{ label: t('bank.title'), to: '/admin/question-bank' }, { label: passage ? t('bank.passage.edit') : t('bank.passage.new') }]}
        actions={
          passage && (
            <>
              <Button variant="secondary" loading={toggleArchive.isPending} onClick={() => toggleArchive.mutate()}>
                {passage.status === 'ARCHIVED' ? t('bank.list.restore') : t('bank.list.archive')}
              </Button>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                {t('bank.passage.delete')}
              </Button>
            </>
          )
        }
      />
      {passage && (
        <div className="ex-meta">
          <RevisionBadges revision={passage.revision} frozen={passage.is_frozen} />
          <ContentStatusBadge status={passage.status} />
          <span className="adm-note">{t('bank.passage.usedBy', { n: passage.groups_count ?? 0 })}</span>
          <span className="adm-note">{t('bank.updatedAt', { date: formatDateTime(passage.updated_at) })}</span>
        </div>
      )}
      {frozen && passage && (
        <Alert tone="warning" role="none" title={t('bank.frozenTitle')}>
          {t('bank.frozenText', { n: passage.revision + 1 })}
        </Alert>
      )}
      <FormAlert message={formError} />
      {newer && (
        <Alert tone="warning" role="none">
          <Link to={`/admin/question-bank/passages/${newer}`}>{t('bank.openLatestRevision')}</Link>
        </Alert>
      )}
      <FormErrorSummary ref={summaryRef} errors={summary} title={t('bank.fixFollowing')} />
      <Card as="section" padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('bank.passage.details')}</legend>
          <div className="adm-grid2">
            <Select
              id="psg-skill"
              label={t('bank.col.skill')}
              required
              placeholder={t('bank.editor.choose')}
              options={enumOptions(PASSAGE_SKILLS, SKILL_KEY, t)}
              value={values.skill}
              onChange={(e) => set('skill', e.target.value === 'LISTENING' ? 'LISTENING' : 'READING')}
            />
            <Select
              id="psg-module"
              label={t('bank.col.module')}
              required
              placeholder={t('bank.editor.choose')}
              options={enumOptions(MODULES, MODULE_KEY, t)}
              value={values.module}
              error={shown.module}
              onChange={(e) => set('module', e.target.value as ExamModule)}
            />
          </div>
          <TextField
            id="psg-title"
            label={t('bank.col.title')}
            required
            maxLength={LIMITS.title}
            value={values.title}
            error={shown.title}
            onChange={(e) => set('title', e.target.value)}
          />
          {reading ? (
            <TinyEditor
              id="psg-body"
              label={t('bank.passage.body')}
              hint={t('bank.passage.bodyHint')}
              value={values.body}
              error={shown.body}
              onChange={(body) => set('body', body)}
              validElements="p,br,strong/b,em/i,u,sup,sub,ul,ol,li,h3,h4,blockquote"
            />
          ) : (
            <>
              <MediaSelect
                id="psg-audio"
                label={t('bank.passage.audio')}
                kinds={['AUDIO']}
                value={values.audioId}
                error={shown.audio_asset_id}
                onChange={(id) => set('audioId', id)}
              />
              {values.audioId !== '' && <AuthorizedMedia id={values.audioId} kind="AUDIO" alt={t('bank.passage.audio')} />}
              <Textarea
                id="psg-transcript"
                label={t('bank.passage.transcript')}
                hint={t('bank.passage.transcriptHint')}
                rows={8}
                value={values.transcript}
                error={shown.transcript}
                onChange={(e) => set('transcript', e.target.value)}
              />
            </>
          )}
          <Select
            id="psg-status"
            label={t('bank.col.status')}
            placeholder={t('bank.editor.choose')}
            hint={t('bank.passage.statusHint')}
            options={[
              { value: 'DRAFT', label: t('bank.enums.contentStatus.DRAFT') },
              { value: 'READY', label: t('bank.enums.contentStatus.READY') },
            ]}
            value={values.status}
            error={shown.status}
            onChange={(e) => set('status', e.target.value === 'READY' ? 'READY' : 'DRAFT')}
          />
        </fieldset>
      </Card>
      <Card as="section" padding="lg">
        <OriginFields
          idPrefix="psg-origin"
          source={values.source}
          confirmed={values.confirm}
          onSource={(v) => set('source', v)}
          onConfirmed={(v) => set('confirm', v)}
          sourceError={shown.source}
          confirmError={shown.confirm_original}
          reconfirm={frozen}
        />
      </Card>
      <div className="adm-sticky-bar">
        <Button type="submit" loading={save.isPending} disabled={save.throttle.locked}>
          {frozen ? t('bank.saveRevision') : t('bank.save')}
        </Button>
        <Button variant="secondary" to="/admin/question-bank">
          {t('common.cancel')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title={t('bank.passage.deleteTitle')}
        description={t('bank.passage.deleteText')}
        confirmLabel={t('bank.passage.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={remove.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    </form>
  )
}

export default function AdminPassageFormPage() {
  const { id } = useParams()
  const query = useQuery({
    queryKey: adminKeys.detail('passages', id ?? ''),
    queryFn: ({ signal }) => getAdminPassage(id ?? '', signal),
    enabled: id !== undefined,
  })
  if (id === undefined) return <PassageForm passage={null} />
  if (query.isPending) return <Skeleton variant="stat" />
  if (query.isError) {
    return <LoadError error={query.error} onRetry={() => void query.refetch()} />
  }
  return <PassageForm key={`${query.data.id}-${query.data.updated_at}`} passage={query.data} />
}
