import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  commitExamImport,
  isApiError,
  updateAdminPassage,
  updateAdminQuestionGroup,
  uploadAdminMedia,
  type CommitBody,
  type ExamModule,
  type ImportResult,
  type QuestionType,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Checkbox, RadioGroup, Select, TextField, Textarea } from '../../../components/ui/fields'
import { FormErrorSummary } from '../../../components/ui/FormErrorSummary'
import { useT } from '../../../i18n/i18nContext'
import { AuthorizedMedia } from '../../exams/AuthorizedMedia'
import { FamilyEditor } from '../../exams/FamilyEditors'
import { LIMITS, MODULES, TYPES_BY_SKILL } from '../../exams/families'
import { changeType, emptyGroup, toGroupBody, validateGroup, type FieldErrors, type GroupDraft } from '../../exams/groupDraft'
import { MODULE_KEY, QUESTION_TYPE_KEY, enumOptions } from '../../exams/labels'
import { MediaSelect } from '../../exams/MediaSelect'
import { newUid } from '../../exams/uid'
import { moveItem } from '../reorder'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { apiReason, fieldErrors, useAdminMutation } from '../useAdminMutation'
import { PART_NUMBERS, paragraphsToHtml, type Paragraph } from './builderLogic'
import { ParagraphsEditor } from './ParagraphsEditor'

/**
 * Create ONE Reading or Listening part test: one passage (paragraphs) or audio, plus any number of question groups.
 * Saved through the existing import commit (`target.mode = new_set`): one transaction creates the passage, the
 * groups and a PART_TEST exam set whose part is labelled "Part n".
 */

type Skill = 'READING' | 'LISTENING'

interface GroupItem {
  uid: string
  draft: GroupDraft
}

const newParagraph = (): Paragraph => ({ uid: newUid(), text: '' })

/** Errors of one part path prefix (`parts.0.groups.2.`) with the prefix removed. */
function under(errors: Record<string, string>, prefix: string): FieldErrors {
  const out: FieldErrors = {}
  for (const [k, v] of Object.entries(errors)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v
  return out
}

export default function PartBuilderPage() {
  const { t } = useT()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const [skill, setSkill] = useState<Skill>(search.get('skill') === 'LISTENING' ? 'LISTENING' : 'READING')
  const [module, setModule] = useState<ExamModule>('BOTH')
  const [partNumber, setPartNumber] = useState('1')
  const [setTitle, setSetTitle] = useState('')
  const [passageTitle, setPassageTitle] = useState('')
  const [paragraphs, setParagraphs] = useState<Paragraph[]>(() => [newParagraph()])
  const [audioId, setAudioId] = useState('')
  const [transcript, setTranscript] = useState('')
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [groups, setGroups] = useState<GroupItem[]>([])
  const [activeUid, setActiveUid] = useState<string | null>(null)
  const [addType, setAddType] = useState<QuestionType>(TYPES_BY_SKILL.READING[0])
  const [confirmOriginal, setConfirmOriginal] = useState(false)
  const [markReady, setMarkReady] = useState(true)
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const summaryRef = useRef<HTMLDivElement>(null)
  const reading = skill === 'READING'

  const typeLabel = (type: QuestionType) => t(QUESTION_TYPE_KEY[type])
  const groupErrors = (g: GroupItem, i: number): FieldErrors => ({
    ...(submitted ? validateGroup({ ...g.draft, status: markReady ? 'READY' : 'DRAFT' }, t) : {}),
    ...under(serverErrors, `parts.0.groups.${i}.`),
  })

  const upload = useAdminMutation(async (file: File) => uploadAdminMedia({ kind: 'AUDIO', file, confirm_original: true }), {
    success: t('examBuilder.part.audioUploaded'),
    onSuccess: (media) => setAudioId(media.id),
  })

  const passageErrors = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    if (submitted) {
      if (passageTitle.trim() === '') out.title = t('examBuilder.errors.titleRequired')
      if (reading && paragraphsToHtml(paragraphs) === '') out.body = t('examBuilder.errors.paragraphRequired')
      if (!reading && audioId === '') out.audio_asset_id = t('examBuilder.errors.audioRequired')
      if (groups.length === 0) out.groups = t('examBuilder.errors.groupRequired')
      if (!confirmOriginal) out.confirm = t('examBuilder.errors.confirmRequired')
    }
    return { ...out, ...under(serverErrors, 'parts.0.passage.'), ...(serverErrors['target.title'] ? { setTitle: serverErrors['target.title'] } : {}) }
  }, [submitted, passageTitle, paragraphs, reading, audioId, groups.length, confirmOriginal, serverErrors, t])

  const edit = <T,>(setter: (v: T) => void) => (v: T) => {
    setServerErrors({})
    setter(v)
  }

  const addGroup = () => {
    const draft = { ...changeType(emptyGroup(skill), addType), module, title: typeLabel(addType) }
    const item = { uid: newUid(), draft }
    setServerErrors({})
    setGroups([...groups, item])
    setActiveUid(item.uid)
  }
  const patchGroup = (uid: string, draft: GroupDraft) => {
    setServerErrors({})
    setGroups(groups.map((g) => (g.uid === uid ? { ...g, draft } : g)))
  }
  const moveGroup = (i: number, to: number) => {
    setServerErrors({})
    setGroups(moveItem(groups, i, to))
  }

  const finalDraft = (g: GroupItem): GroupDraft => ({ ...g.draft, module, status: markReady ? 'READY' : 'DRAFT', confirmOriginal: true })

  const save = useAdminMutation(
    async () => {
      const body: CommitBody = {
        skill,
        module,
        confirm_original: true,
        target: { mode: 'new_set', title: setTitle.trim() || undefined },
        parts: [
          {
            part_number: Number(partNumber),
            passage: reading
              ? { title: passageTitle.trim(), body: paragraphsToHtml(paragraphs) }
              : { title: passageTitle.trim(), transcript: transcript.trim() || null, audio_asset_id: audioId },
            groups: groups.map((g) => {
              const b = toGroupBody(finalDraft(g))
              return { question_type: b.question_type, title: b.title, instruction: b.instruction, payload: b.payload, questions: b.questions }
            }),
          },
        ],
      }
      const result: ImportResult = await commitExamImport(body)
      // The import stores DRAFT content; publishing needs READY, so the optional follow-up marks it ready.
      let notReady = 0
      const created = result.passages[0]
      if (markReady && created) {
        try {
          await updateAdminPassage(created.id, { status: 'READY' })
        } catch {
          notReady++
        }
        for (const [i, id] of created.group_ids.entries()) {
          try {
            await updateAdminQuestionGroup(id, { ...toGroupBody(finalDraft(groups[i])), source: undefined })
          } catch {
            notReady++
          }
        }
      }
      return { result, notReady }
    },
    {
      success: ({ notReady }) => (notReady > 0 ? t('examBuilder.part.createdNotReady', { n: notReady }) : t('examBuilder.part.created')),
      onSuccess: ({ result }) => navigate(result.exam_set ? `/admin/exam-sets/${result.exam_set.id}` : '/admin/exam-sets'),
      onError: (error) => {
        setServerErrors(fieldErrors(error))
        const reason = apiReason(error)
        if (reason === 'import_duplicate') setFormError(t('examBuilder.errors.duplicate'))
        else if (isApiError(error) && (error.status === 409 || error.status === 413 || error.status === 422)) setFormError(error.message)
      },
    },
  )

  const groupHasError = (g: GroupItem, i: number) => Object.keys(groupErrors(g, i)).length > 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    const bad = groups.findIndex((g) => Object.keys(validateGroup({ ...g.draft, status: markReady ? 'READY' : 'DRAFT' }, t)).length > 0)
    const missing = passageTitle.trim() === '' || (reading ? paragraphsToHtml(paragraphs) === '' : audioId === '') || groups.length === 0 || !confirmOriginal
    if (bad >= 0) setActiveUid(groups[bad].uid)
    if (bad >= 0 || missing) {
      summaryRef.current?.focus()
      return
    }
    save.mutate()
  }

  const summary = [
    ...Object.entries(passageErrors).map(([key, message]) => ({ fieldId: `pb-${key}`, message })),
    ...groups.flatMap((g, i) =>
      Object.entries(groupErrors(g, i))
        .slice(0, 3)
        .map(([path, message]) => ({ fieldId: `grp-${path}`, message: `${t('examBuilder.part.groupN', { n: i + 1 })}: ${message}` })),
    ),
  ]

  const partOptions = PART_NUMBERS[skill].map((n) => ({ value: String(n), label: t('examBuilder.part.partN', { n }) }))
  const typeOptions = TYPES_BY_SKILL[skill].map((type) => ({ value: type, label: typeLabel(type) }))
  const title = t('examBuilder.part.title')

  return (
    <form onSubmit={submit} noValidate className="stack">
      <AdminSeo title={title} />
      <AdminPageHeader
        title={title}
        description={t('examBuilder.part.description')}
        breadcrumb={[{ label: t('examImport.breadcrumbExams'), to: '/admin/exam-sets' }, { label: title }]}
      />
      <FormAlert message={formError} />
      <FormErrorSummary ref={summaryRef} errors={submitted ? summary : []} title={t('bank.fixFollowing')} />

      <Card as="section" padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('examBuilder.part.details')}</legend>
          <RadioGroup
            id="pb-skill"
            name="pb-skill"
            legend={t('bank.col.skill')}
            variant="pills"
            required
            disabled={groups.length > 0}
            hint={groups.length > 0 ? t('examBuilder.part.skillLocked') : undefined}
            value={skill}
            options={[
              { value: 'READING', label: t('bank.enums.skill.READING') },
              { value: 'LISTENING', label: t('bank.enums.skill.LISTENING') },
            ]}
            onChange={(v) => {
              const next: Skill = v === 'LISTENING' ? 'LISTENING' : 'READING'
              setSkill(next)
              setAddType(TYPES_BY_SKILL[next][0])
              if (Number(partNumber) > PART_NUMBERS[next].length) setPartNumber('1')
            }}
          />
          <div className="adm-grid2">
            <Select id="pb-part" label={t('examBuilder.part.partNumber')} required value={partNumber} options={partOptions} onChange={(e) => setPartNumber(e.target.value)} />
            <Select
              id="pb-module"
              label={t('bank.col.module')}
              required
              options={enumOptions(MODULES, MODULE_KEY, t)}
              value={module}
              onChange={(e) => setModule(e.target.value as ExamModule)}
            />
          </div>
          <TextField
            id="pb-setTitle"
            label={t('examBuilder.part.setTitle')}
            hint={t('examBuilder.part.setTitleHint')}
            maxLength={190}
            value={setTitle}
            error={passageErrors.setTitle}
            onChange={(e) => edit(setSetTitle)(e.target.value)}
          />
        </fieldset>
      </Card>

      <Card as="section" padding="lg">
        <div className="stack">
          <h2 className="ex-h">{reading ? t('examBuilder.part.passageHeading') : t('examBuilder.part.audioHeading')}</h2>
          <TextField
            id="pb-title"
            label={t('examBuilder.part.passageTitle')}
            required
            maxLength={LIMITS.title}
            value={passageTitle}
            error={passageErrors.title}
            onChange={(e) => edit(setPassageTitle)(e.target.value)}
          />
          {reading ? (
            <div id="pb-body">
              <ParagraphsEditor idPrefix="pb-para" paragraphs={paragraphs} onChange={edit(setParagraphs)} error={passageErrors.body} />
            </div>
          ) : (
            <div className="stack" id="pb-audio_asset_id">
              <p className="adm-note">{t('examBuilder.part.audioHint')}</p>
              <MediaSelect
                id="pb-audio"
                label={t('bank.passage.audio')}
                kinds={['AUDIO']}
                value={audioId}
                error={passageErrors.audio_asset_id}
                onChange={edit(setAudioId)}
              />
              <TextField
                id="pb-audio-file"
                type="file"
                label={t('examBuilder.part.audioFile')}
                accept=".mp3,.m4a,audio/mpeg,audio/mp4"
                disabled={!confirmOriginal}
                hint={confirmOriginal ? undefined : t('examBuilder.part.audioConfirmFirst')}
                onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
              />
              <div className="adm-actions">
                <Button variant="secondary" disabled={!confirmOriginal || !audioFile || upload.throttle.locked} loading={upload.isPending} onClick={() => audioFile && upload.mutate(audioFile)}>
                  {t('examBuilder.part.audioUpload')}
                </Button>
              </div>
              {audioId !== '' && <AuthorizedMedia id={audioId} kind="AUDIO" alt={t('bank.passage.audio')} />}
              <Textarea
                id="pb-transcript"
                label={t('bank.passage.transcript')}
                hint={t('bank.passage.transcriptHint')}
                rows={6}
                value={transcript}
                error={passageErrors.transcript}
                onChange={(e) => edit(setTranscript)(e.target.value)}
              />
            </div>
          )}
        </div>
      </Card>

      <section aria-labelledby="pb-groups-h" className="stack" id="pb-groups">
        <h2 className="ex-h" id="pb-groups-h">
          {t('examBuilder.part.groupsHeading', { n: groups.length })}
        </h2>
        <p className="adm-note">{reading ? t('examBuilder.part.groupsHintReading') : t('examBuilder.part.groupsHintListening')}</p>
        {passageErrors.groups && (
          <p className="field__error" role="alert">
            {passageErrors.groups}
          </p>
        )}
        <ol className="ex-list">
          {groups.map((g, i) => {
            const open = activeUid === g.uid
            const errors = groupErrors(g, i)
            return (
              <li key={g.uid}>
                <Card as="section" padding="md" aria-label={t('examBuilder.part.groupN', { n: i + 1 })}>
                  <div className="stack">
                    <div className="ex-q__head">
                      <h3>
                        {t('examBuilder.part.groupN', { n: i + 1 })}: {g.draft.title || typeLabel(g.draft.questionType)}
                      </h3>
                      <div className="adm-actions">
                        <Badge tone="neutral">{typeLabel(g.draft.questionType)}</Badge>
                        <span className="adm-note">{t('examBuilder.part.questionsCount', { n: g.draft.questions.length })}</span>
                        {groupHasError(g, i) && <Badge tone="error">{t('examBuilder.part.hasErrors')}</Badge>}
                      </div>
                    </div>
                    <div className="adm-actions">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-expanded={open}
                        aria-label={open ? t('examBuilder.part.collapseGroup', { n: i + 1 }) : t('examBuilder.part.editGroup', { n: i + 1 })}
                        onClick={() => setActiveUid(open ? null : g.uid)}
                      >
                        {open ? t('examBuilder.part.collapse') : t('examBuilder.part.edit')}
                      </Button>
                      <Button variant="ghost" size="sm" iconOnly aria-label={t('examBuilder.part.moveGroupUp', { n: i + 1 })} disabled={i === 0} onClick={() => moveGroup(i, i - 1)}>
                        <ArrowUp size={18} aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={t('examBuilder.part.moveGroupDown', { n: i + 1 })}
                        disabled={i === groups.length - 1}
                        onClick={() => moveGroup(i, i + 1)}
                      >
                        <ArrowDown size={18} aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={t('examBuilder.part.removeGroup', { n: i + 1 })}
                        onClick={() => {
                          setServerErrors({})
                          setGroups(groups.filter((x) => x.uid !== g.uid))
                          if (open) setActiveUid(null)
                        }}
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </Button>
                    </div>
                    {open && (
                      // Only the open group is mounted: the shared family editors use fixed field ids.
                      <div className="stack">
                        <TextField
                          id="grp-title"
                          label={t('bank.col.title')}
                          required
                          maxLength={LIMITS.title}
                          value={g.draft.title}
                          error={errors.title}
                          onChange={(e) => patchGroup(g.uid, { ...g.draft, title: e.target.value })}
                        />
                        <Textarea
                          id="grp-instruction"
                          label={t('bank.group.instruction')}
                          hint={t('bank.group.instructionHint')}
                          rows={3}
                          value={g.draft.instruction}
                          error={errors.instruction}
                          onChange={(e) => patchGroup(g.uid, { ...g.draft, instruction: e.target.value })}
                        />
                        <FamilyEditor draft={g.draft} onChange={(d) => patchGroup(g.uid, d)} errors={errors} disabled={save.isPending} />
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            )
          })}
        </ol>
        {groups.length === 0 && <p className="adm-note">{t('examBuilder.part.noGroups')}</p>}
        <div className="ex-pick">
          <Select
            id="pb-add-type"
            label={t('examBuilder.part.groupType')}
            fieldClassName="ex-pick__field"
            options={typeOptions}
            value={addType}
            onChange={(e) => setAddType(e.target.value as QuestionType)}
          />
          <Button variant="secondary" leftIcon={<Plus size={16} aria-hidden="true" />} onClick={addGroup}>
            {t('examBuilder.part.addGroup')}
          </Button>
        </div>
      </section>

      <Card as="section" padding="lg">
        <div className="stack">
          <Alert tone="info" role="none">
            {t('examBuilder.part.keysNote')}
          </Alert>
          <div id="pb-confirm">
            <Checkbox
              id="pb-confirm-original"
              label={t('examBuilder.part.confirmOriginal')}
              checked={confirmOriginal}
              error={passageErrors.confirm}
              onChange={(e) => setConfirmOriginal(e.target.checked)}
            />
          </div>
          <Checkbox
            id="pb-mark-ready"
            label={t('examBuilder.part.markReady')}
            description={t('examBuilder.part.markReadyHint')}
            checked={markReady}
            onChange={(e) => setMarkReady(e.target.checked)}
          />
        </div>
      </Card>

      <div className="adm-sticky-bar">
        <Button type="submit" loading={save.isPending} disabled={save.throttle.locked}>
          {t('examBuilder.part.create')}
        </Button>
        <Button variant="secondary" to="/admin/exam-sets">
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
