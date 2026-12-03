import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import {
  archiveAdminQuestionGroup,
  createAdminQuestionGroup,
  deleteAdminQuestionGroup,
  getAdminQuestionGroup,
  isApiError,
  restoreAdminQuestionGroup,
  updateAdminQuestionGroup,
  type ExamModule,
  type ExamSkill,
  type GroupUsage,
  type GroupWrite,
  type QuestionGroupBody,
  type QuestionType,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select, TextField, Textarea } from '../../components/ui/fields'
import { FormErrorSummary } from '../../components/ui/FormErrorSummary'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { adminKeys } from '../../features/admin/keys'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert, formatDateTime, useUnsavedChangesGuard } from '../../features/admin/ui'
import { latestRevisionId, useErrorText } from '../../features/exams/bankErrors'
import { PassagePickerDialog } from '../../features/exams/BankPickerDialog'
import { FamilyEditor } from '../../features/exams/FamilyEditors'
import { LIMITS, MODULES, SKILLS, TYPES_BY_SKILL, familyOf, hasPassage } from '../../features/exams/families'
import {
  changeSkill,
  changeType,
  draftSignature,
  emptyGroup,
  fromGroup,
  toGroupBody,
  validateGroup,
  type FieldErrors,
  type GroupDraft,
} from '../../features/exams/groupDraft'
import { FAMILY_KEY, MODULE_KEY, QUESTION_TYPE_KEY, SKILL_KEY, PUBLICATION_STATUS_KEY, enumOptions } from '../../features/exams/labels'
import { ContentStatusBadge, LoadError, OriginFields, RevisionBadges } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import '../pages.css'

interface Loaded {
  group: GroupWrite['data']
  usage: GroupUsage[]
}

function GroupForm({ loaded }: { loaded: Loaded | null }) {
  const { t } = useT()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const group = loaded?.group ?? null
  const initial = useMemo(() => (group ? fromGroup(group) : emptyGroup()), [group])
  const [draft, setDraft] = useState<GroupDraft>(initial)
  const [serverErrors, setServerErrors] = useState<FieldErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [newer, setNewer] = useState<string | null>(null)
  const [pickPassage, setPickPassage] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const summaryRef = useRef<HTMLDivElement>(null)

  const dirty = draftSignature(draft) !== draftSignature(initial)
  const guard = useUnsavedChangesGuard(dirty)
  const frozen = group?.is_frozen ?? false
  const locked = group !== null // skill and type cannot change after creation (API 422)

  const edit = (next: GroupDraft) => {
    setServerErrors({})
    setDraft(next)
  }
  const patch = (p: Partial<GroupDraft>) => edit({ ...draft, ...p })

  const clientErrors = useMemo(() => validateGroup(draft, t), [draft, t])
  const errors: FieldErrors = { ...(submitted ? clientErrors : {}), ...serverErrors }

  const save = useAdminMutation(
    (body: QuestionGroupBody) => (group ? updateAdminQuestionGroup(group.id, body) : createAdminQuestionGroup(body)),
    {
      success: (res) => (res.meta?.revised ? t('bank.group.revisionCreated', { n: res.data.revision }) : t('bank.group.saved')),
      onSuccess: (res) => {
        if (!group || res.meta?.revised) {
          guard.allowNext()
          navigate(`/admin/question-bank/groups/${res.data.id}`, { replace: true })
        }
      },
      onError: (err) => {
        setServerErrors(fieldErrors(err))
        setNewer(latestRevisionId(err))
        if (isApiError(err) && (err.status === 409 || err.status === 422)) setFormError(errorText(err))
      },
    },
  )
  const toggleArchive = useAdminMutation(
    () => (group?.status === 'ARCHIVED' ? restoreAdminQuestionGroup(group.id) : archiveAdminQuestionGroup(group?.id ?? '')),
    { success: group?.status === 'ARCHIVED' ? t('bank.list.restored') : t('bank.list.archived') },
  )
  const remove = useAdminMutation(() => deleteAdminQuestionGroup(group?.id ?? ''), {
    success: t('bank.group.deleted'),
    onSuccess: () => {
      guard.allowNext()
      navigate('/admin/question-bank?tab=groups')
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
      else document.getElementById(`grp-${found[0]}`)?.focus()
      return
    }
    save.mutate(toGroupBody(draft))
  }

  const summary = Object.entries(errors)
    .filter(([, m]) => m)
    .slice(0, 12)
    .map(([path, message]) => {
      const q = /^questions\.(\d+)\./.exec(path)
      return { fieldId: `grp-${path}`, message: q ? `${t('bank.editor.question', { n: Number(q[1]) + 1 })}: ${message}` : message }
    })

  const types = TYPES_BY_SKILL[draft.skill]
  const family = familyOf(draft.questionType)
  const title = group ? t('bank.group.editTitle', { title: group.title }) : t('bank.group.createTitle')
  return (
    <form onSubmit={submit} noValidate className="stack">
      {guard.node}
      <AdminSeo title={title} />
      <AdminPageHeader
        title={title}
        breadcrumb={[{ label: t('bank.title'), to: '/admin/question-bank?tab=groups' }, { label: group ? t('bank.passage.edit') : t('bank.passage.new') }]}
        actions={
          group && (
            <>
              <Button variant="secondary" loading={toggleArchive.isPending} onClick={() => toggleArchive.mutate()}>
                {group.status === 'ARCHIVED' ? t('bank.list.restore') : t('bank.list.archive')}
              </Button>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                {t('bank.group.delete')}
              </Button>
            </>
          )
        }
      />
      {group && (
        <div className="ex-meta">
          <RevisionBadges revision={group.revision} frozen={group.is_frozen} />
          <ContentStatusBadge status={group.status} />
          <span className="adm-note">{t('bank.updatedAt', { date: formatDateTime(group.updated_at) })}</span>
        </div>
      )}
      {frozen && group && (
        <Alert tone="warning" role="none" title={t('bank.frozenTitle')}>
          {t('bank.frozenText', { n: group.revision + 1 })}
        </Alert>
      )}
      <Alert tone="info" role="none">
        {t('bank.group.keysNote')}
      </Alert>
      <FormAlert message={formError} />
      {newer && (
        <Alert tone="warning" role="none">
          <Link to={`/admin/question-bank/groups/${newer}`}>{t('bank.openLatestRevision')}</Link>
        </Alert>
      )}
      <FormErrorSummary ref={summaryRef} errors={submitted || Object.keys(serverErrors).length > 0 ? summary : []} title={t('bank.fixFollowing')} />

      <Card as="section" padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('bank.group.details')}</legend>
          <div className="adm-grid2">
            <Select
              id="grp-skill"
              label={t('bank.col.skill')}
              required
              disabled={locked}
              placeholder={t('bank.editor.choose')}
              options={enumOptions(SKILLS, SKILL_KEY, t)}
              value={draft.skill}
              error={errors.skill}
              onChange={(e) => edit(changeSkill(draft, e.target.value as ExamSkill))}
            />
            <Select
              id="grp-question_type"
              label={t('bank.col.type')}
              required
              disabled={locked}
              placeholder={t('bank.editor.choose')}
              hint={locked ? t('bank.group.typeLocked') : t('bank.group.familyHint', { family: t(FAMILY_KEY[family]) })}
              options={enumOptions(types, QUESTION_TYPE_KEY, t)}
              value={draft.questionType}
              error={errors.question_type}
              onChange={(e) => edit(changeType(draft, e.target.value as QuestionType))}
            />
            <Select
              id="grp-module"
              label={t('bank.col.module')}
              required
              placeholder={t('bank.editor.choose')}
              options={enumOptions(MODULES, MODULE_KEY, t)}
              value={draft.module}
              error={errors.module}
              onChange={(e) => patch({ module: e.target.value as ExamModule })}
            />
            <Select
              id="grp-status"
              label={t('bank.col.status')}
              placeholder={t('bank.editor.choose')}
              hint={t('bank.group.statusHint')}
              options={[
                { value: 'DRAFT', label: t('bank.enums.contentStatus.DRAFT') },
                { value: 'READY', label: t('bank.enums.contentStatus.READY') },
              ]}
              value={draft.status}
              error={errors.status}
              onChange={(e) => patch({ status: e.target.value === 'READY' ? 'READY' : 'DRAFT' })}
            />
          </div>
          {hasPassage(draft.skill) && (
            <div className="ex-pick" id="grp-passage_id">
              <p className="ex-pick__field">
                <span className="field__label">{t('bank.group.passage')}</span>
                <br />
                {draft.passage ? `${draft.passage.title} (${t('bank.revision', { n: draft.passage.revision })})` : t('bank.group.noPassage')}
                {errors.passage_id && <span className="field__error">{errors.passage_id}</span>}
              </p>
              <Button variant="secondary" size="sm" onClick={() => setPickPassage(true)}>
                {draft.passage ? t('bank.group.changePassage') : t('bank.group.choosePassage')}
              </Button>
              {draft.passage && (
                <Button variant="ghost" size="sm" onClick={() => patch({ passage: null })}>
                  {t('bank.group.removePassage')}
                </Button>
              )}
            </div>
          )}
          <TextField
            id="grp-title"
            label={t('bank.col.title')}
            required
            maxLength={LIMITS.title}
            value={draft.title}
            error={errors.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
          <Textarea
            id="grp-instruction"
            label={t('bank.group.instruction')}
            hint={t('bank.group.instructionHint')}
            rows={3}
            value={draft.instruction}
            error={errors.instruction}
            onChange={(e) => patch({ instruction: e.target.value })}
          />
        </fieldset>
      </Card>

      <FamilyEditor draft={draft} onChange={edit} errors={errors} disabled={save.isPending} />

      <Card as="section" padding="lg">
        <OriginFields
          idPrefix="grp-origin"
          source={draft.source}
          confirmed={draft.confirmOriginal}
          onSource={(source) => patch({ source })}
          onConfirmed={(confirmOriginal) => patch({ confirmOriginal })}
          sourceError={errors.source}
          confirmError={errors.confirm_original}
          reconfirm={frozen}
        />
      </Card>

      {loaded && (
        <Card as="section" padding="lg">
          <h2 className="ex-h">{t('bank.group.usage')}</h2>
          {loaded.usage.length === 0 ? (
            <p className="adm-note">{t('bank.group.notUsed')}</p>
          ) : (
            <>
              <p className="adm-note">{t('bank.group.usedIn', { n: loaded.usage.length })}</p>
              <ul className="adm-rows">
                {loaded.usage.map((u) => (
                  <li key={`${u.exam_set_id}-${u.version}`} className="adm-row">
                    <Link to={`/admin/exam-sets/${u.exam_set_id}/versions/${u.version}`}>
                      {t('exams.versionLabel', { title: u.title, n: u.version })}
                    </Link>
                    <span className="adm-note">{t(PUBLICATION_STATUS_KEY[u.status])}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      <div className="adm-sticky-bar">
        <Button type="submit" loading={save.isPending} disabled={save.throttle.locked}>
          {frozen ? t('bank.saveRevision') : t('bank.save')}
        </Button>
        <Button variant="secondary" to="/admin/question-bank?tab=groups">
          {t('common.cancel')}
        </Button>
        {dirty && <span className="adm-note">{t('bank.unsaved')}</span>}
      </div>

      <PassagePickerDialog
        open={pickPassage}
        skill={draft.skill}
        onClose={() => setPickPassage(false)}
        onPick={(p) => {
          patch({ passage: { id: p.id, title: p.title, revision: p.revision } })
          setPickPassage(false)
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        title={t('bank.group.deleteTitle')}
        description={t('bank.group.deleteText')}
        confirmLabel={t('bank.group.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={remove.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
      />
    </form>
  )
}

export default function AdminQuestionGroupFormPage() {
  const { id } = useParams()
  const query = useQuery({
    queryKey: adminKeys.detail('question-groups', id ?? ''),
    queryFn: ({ signal }) => getAdminQuestionGroup(id ?? '', signal),
    enabled: id !== undefined,
  })
  if (id === undefined) return <GroupForm loaded={null} />
  if (query.isPending) return <Skeleton variant="stat" />
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />
  const { data, meta } = query.data
  return <GroupForm key={`${data.id}-${data.updated_at}`} loaded={{ group: data, usage: meta?.usage ?? [] }} />
}
