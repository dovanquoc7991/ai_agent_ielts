import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import {
  archiveAdminExamVersion,
  createAdminExamVersion,
  deleteAdminExamVersion,
  getAdminExamSet,
  getAdminExamVersion,
  isApiError,
  publishAdminExamVersion,
  updateAdminExamVersion,
  validateAdminExamVersion,
  type AdminExamSet,
  type AdminExamVersion,
  type ExamMode,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Checkbox, Textarea } from '../../components/ui/fields'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, formatDateTime, useUnsavedChangesGuard } from '../../features/admin/ui'
import { useErrorText } from '../../features/exams/bankErrors'
import { Composer } from '../../features/exams/Composer'
import { ConfigEditor } from '../../features/exams/ConfigEditor'
import {
  elementIdForPath,
  errorsUnder,
  fromVersion,
  validateVersion,
  versionSignature,
  toVersionBody,
  type VersionDraft,
  type VersionErrors,
} from '../../features/exams/composerDraft'
import { MODES } from '../../features/exams/families'
import { MODE_KEY, PUBLICATION_STATUS_KEY } from '../../features/exams/labels'
import { LoadError, PublicationBadge } from '../../features/exams/shared'
import { ValidatePanel, type ValidationView } from '../../features/exams/ValidatePanel'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

function jumpTo(path: string) {
  const el = document.getElementById(elementIdForPath(path))
  if (!el) return
  el.scrollIntoView?.({ block: 'center' })
  el.focus()
}

function VersionEditor({ set, version }: { set: AdminExamSet; version: AdminExamVersion }) {
  const { t } = useT()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const initial = useMemo(() => fromVersion(version), [version])
  const [draft, setDraft] = useState<VersionDraft>(initial)
  const [serverErrors, setServerErrors] = useState<VersionErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [result, setResult] = useState<ValidationView | null>(null)
  const [validating, setValidating] = useState(false)
  const [dialog, setDialog] = useState<'publish' | 'archive' | 'delete' | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const readOnly = version.immutable || version.status !== 'DRAFT'
  const dirty = !readOnly && versionSignature(draft) !== versionSignature(initial)
  const guard = useUnsavedChangesGuard(dirty)
  const setPath = `/admin/exam-sets/${set.id}`
  const draftVersion = set.versions?.find((v) => v.status === 'DRAFT')

  const change = (next: VersionDraft) => {
    setServerErrors({})
    setResult(null)
    setDraft(next)
  }
  const clientErrors = useMemo(() => validateVersion(draft, t), [draft, t])
  const errors: VersionErrors = { ...(submitted ? clientErrors : {}), ...serverErrors }

  const save = useAdminMutation(() => updateAdminExamVersion(set.id, version.version, toVersionBody(draft)), {
    success: t('exams.version.saved'),
    onError: (err) => {
      setServerErrors(fieldErrors(err))
      if (isApiError(err) && (err.status === 409 || err.status === 422)) setFormError(errorText(err))
    },
  })
  const publish = useAdminMutation(() => publishAdminExamVersion(set.id, version.version), {
    success: t('exams.version.published'),
    onSuccess: () => {
      setDialog(null)
      setResult(null)
    },
    onError: (err) => {
      setDialog(null)
      if (isApiError(err) && err.reason === 'publish_validation_failed') {
        setResult({ valid: false, issues: err.errors ?? {} })
        window.setTimeout(() => panelRef.current?.focus(), 0)
      } else setFormError(errorText(err))
    },
  })
  const archive = useAdminMutation(() => archiveAdminExamVersion(set.id, version.version), {
    success: t('exams.version.archived'),
    onSuccess: () => setDialog(null),
    onError: (err) => {
      setDialog(null)
      setFormError(errorText(err))
    },
  })
  const remove = useAdminMutation(() => deleteAdminExamVersion(set.id, version.version), {
    success: t('exams.version.deleted'),
    onSuccess: () => {
      guard.allowNext()
      navigate(setPath)
    },
    onError: (err) => {
      setDialog(null)
      setFormError(errorText(err))
    },
  })
  const newDraft = useAdminMutation(() => createAdminExamVersion(set.id), {
    success: t('exams.version.draftCreated'),
    onSuccess: (v) => navigate(`${setPath}/versions/${v.version}`),
    onError: (err) => setFormError(errorText(err)),
  })

  const runValidate = async () => {
    setValidating(true)
    setFormError(null)
    try {
      setResult(await validateAdminExamVersion(set.id, version.version))
      window.setTimeout(() => panelRef.current?.focus(), 0)
    } catch (err) {
      setFormError(errorText(err))
    } finally {
      setValidating(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (Object.keys(clientErrors).length > 0) {
      jumpTo(Object.keys(clientErrors)[0])
      return
    }
    save.mutate()
  }

  const toggleMode = (mode: ExamMode, on: boolean) =>
    change({ ...draft, allowedModes: MODES.filter((m) => (m === mode ? on : draft.allowedModes.includes(m))) })

  const title = t('exams.versionLabel', { title: set.title, n: version.version })
  return (
    <form onSubmit={submit} noValidate className="stack">
      {guard.node}
      <AdminSeo title={title} />
      <AdminPageHeader
        title={title}
        breadcrumb={[{ label: t('exams.title'), to: '/admin/exam-sets' }, { label: set.title, to: setPath }, { label: t('exams.versionN', { n: version.version }) }]}
        actions={
          <>
            <Button variant="secondary" to={`${setPath}/versions/${version.version}/preview`}>
              {t('exams.preview.open')}
            </Button>
            <Button variant="primary" to={`${setPath}/versions/${version.version}/student-preview`}>
              {t('exams.studentPreview.open')}
            </Button>
          </>
        }
      />
      <div id="ex-version-top" tabIndex={-1} className="ex-meta">
        <PublicationBadge status={version.status} />
        {version.is_current && <Badge tone="accent">{t('exams.version.current')}</Badge>}
        {version.published_at && <span className="adm-note">{t('exams.version.publishedAt', { date: formatDateTime(version.published_at) })}</span>}
      </div>
      {readOnly && (
        <Alert tone="info" role="none" title={t('exams.version.readOnlyTitle', { status: t(PUBLICATION_STATUS_KEY[version.status]) })}>
          <p>{t('exams.version.readOnlyText')}</p>
          <div className="adm-actions">
            {draftVersion ? (
              <Button variant="secondary" to={`${setPath}/versions/${draftVersion.version}`}>
                {t('exams.version.openDraft', { n: draftVersion.version })}
              </Button>
            ) : (
              <Button variant="secondary" loading={newDraft.isPending} onClick={() => newDraft.mutate()}>
                {t('exams.version.createDraft')}
              </Button>
            )}
            {version.status === 'PUBLISHED' && (
              <Button variant="ghost" onClick={() => setDialog('archive')}>
                {t('exams.version.archive')}
              </Button>
            )}
          </div>
        </Alert>
      )}
      <FormAlert message={formError} />

      <Card as="section" padding="lg">
        <fieldset id="ex-modes" tabIndex={-1} className="adm-fieldset" disabled={readOnly}>
          <legend>{t('exams.version.modes')}</legend>
          <p className="adm-note">{t('exams.version.modesHint')}</p>
          <div className="adm-actions">
            {MODES.map((mode) => (
              <Checkbox
                key={mode}
                label={t(MODE_KEY[mode])}
                checked={draft.allowedModes.includes(mode)}
                onChange={(e) => toggleMode(mode, e.target.checked)}
              />
            ))}
          </div>
          {errors.allowed_modes && <p className="field__error" role="alert">{errors.allowed_modes}</p>}
          {draft.allowedModes.map((mode) => (
            <details key={mode} className="ex-more">
              <summary>{t('exams.version.modeConfig', { mode: t(MODE_KEY[mode]) })}</summary>
              <p className="adm-note">{t('exams.version.modeConfigHint')}</p>
              <ConfigEditor
                idPrefix={`ex-mode-${mode}`}
                value={draft.modeConfig[mode] ?? {}}
                onChange={(cfg) => change({ ...draft, modeConfig: { ...draft.modeConfig, [mode]: cfg } })}
                errors={errorsUnder(errors, `config.${mode}.`)}
                disabled={readOnly}
              />
            </details>
          ))}
          <Textarea
            id="ex-notes"
            label={t('exams.version.notes')}
            rows={2}
            value={draft.notes}
            error={errors.notes}
            onChange={(e) => change({ ...draft, notes: e.target.value })}
          />
        </fieldset>
      </Card>

      <Composer draft={draft} onChange={change} errors={errors} readOnly={readOnly} setSkill={set.skill} />

      <div ref={panelRef} tabIndex={-1} aria-live="polite" className="ex-validate">
        {result && <ValidatePanel result={result} onJump={jumpTo} />}
      </div>

      {!readOnly && (
        <div className="adm-sticky-bar">
          <Button type="submit" loading={save.isPending} disabled={save.throttle.locked || !dirty}>
            {t('exams.version.save')}
          </Button>
          <Button variant="secondary" loading={validating} disabled={dirty} onClick={() => void runValidate()}>
            {t('exams.version.validate')}
          </Button>
          <Button variant="accent" disabled={dirty || publish.throttle.locked} onClick={() => setDialog('publish')}>
            {t('exams.version.publish')}
          </Button>
          <Button variant="ghost" onClick={() => setDialog('delete')}>
            {t('exams.version.delete')}
          </Button>
          {dirty && <span className="adm-note">{t('exams.version.saveFirst')}</span>}
        </div>
      )}

      <ConfirmDialog
        open={dialog === 'publish'}
        title={t('exams.version.publishTitle', { n: version.version })}
        description={t('exams.version.publishText')}
        confirmLabel={t('exams.version.publish')}
        cancelLabel={t('common.cancel')}
        loading={publish.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => publish.mutate()}
      />
      <ConfirmDialog
        open={dialog === 'archive'}
        title={t('exams.version.archiveTitle', { n: version.version })}
        description={t('exams.version.archiveText')}
        confirmLabel={t('exams.version.archive')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={archive.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => archive.mutate()}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title={t('exams.version.deleteTitle', { n: version.version })}
        description={t('exams.version.deleteText')}
        confirmLabel={t('exams.version.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={remove.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => remove.mutate()}
      />
    </form>
  )
}

export default function AdminExamVersionPage() {
  const { id = '', version = '' } = useParams()
  const number = Number.parseInt(version, 10)
  const setQuery = useQuery({ queryKey: adminKeys.detail('exam-sets', id), queryFn: ({ signal }) => getAdminExamSet(id, signal) })
  const versionQuery = useQuery({
    queryKey: adminKeys.detail('exam-versions', `${id}/${number}`),
    queryFn: ({ signal }) => getAdminExamVersion(id, number, signal),
    enabled: Number.isInteger(number),
  })
  const error = setQuery.error ?? versionQuery.error
  if (error) return <LoadError error={error} onRetry={() => { void setQuery.refetch(); void versionQuery.refetch() }} />
  if (!setQuery.data || !versionQuery.data) return <Skeleton variant="stat" />
  return <VersionEditor key={`${versionQuery.data.version}-${versionQuery.data.updated_at}`} set={setQuery.data} version={versionQuery.data} />
}

