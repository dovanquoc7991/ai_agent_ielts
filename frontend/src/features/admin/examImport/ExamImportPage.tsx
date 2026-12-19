import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { Link } from 'react-router'
import {
  commitExamImport,
  convertExamImport,
  getAdminExamSet,
  isApiError,
  listAdminExamSets,
  uploadAdminMedia,
  type CommitBody,
  type DraftGroup,
  type DraftPart,
  type ExamModule,
  type ExamSkill,
  type ImportDraft,
  type ImportIssue,
  type ImportResult,
  type ImportSeverity,
  type QuestionType,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Checkbox, RadioGroup, Select, TextField } from '../../../components/ui/fields'
import { TinyEditor } from '../../../components/ui/TinyEditor'
import { editorToTemplate, gapsIn, gapsToEditor } from './templateGaps'
import { firstNumbers, groupView } from './draftView'
import { GroupReview, OptionBoxes } from './GroupReview'
import { PartPreview } from './PartPreview'
import { useT } from '../../../i18n/i18nContext'
import en from '../../../i18n/messages/en'
import type { MessageKey } from '../../../i18n/types'
import { MODULE_KEY, QUESTION_TYPE_KEY, SKILL_KEY, enumOptions } from '../../exams/labels'
import { AdminPageHeader, AdminSeo } from '../ui'
import { apiReason, fieldErrors, useAdminMutation } from '../useAdminMutation'
import { GROUP_KINDS, analyzeReadingDocx, parseReadingDocx, toReferenceTest, type GroupKind, type ParserWarning, type ReadingDocxAnalysis } from './docxParser'
import { ImportFileError, parseReferenceJson, type ReferenceTest } from './referenceJson'
import { checkDocx, checkJsonFile } from './zipCheck'

/**
 * Fast import of Reading / Listening parts (docs/architecture/EXAM_IMPORT.md, ADR-022).
 * The browser reads the file (JSON or Word) into references-format JSON; the server converts, validates and stores it.
 */

const SKILLS: ExamSkill[] = ['READING', 'LISTENING']
const MODULES: ExamModule[] = ['ACADEMIC', 'GENERAL_TRAINING', 'BOTH']
const SEVERITIES: ImportSeverity[] = ['ERROR', 'WARNING', 'INFO']
const KNOWN = {
  fileError: new Set(Object.keys(en.examImport.fileError)),
  parserWarning: new Set(Object.keys(en.examImport.parserWarning)),
  issue: new Set(Object.keys(en.examImport.issue)),
}
type Target = 'bank' | 'new_set' | 'existing_version'

/** Admin edits made in the review step, applied on top of the server draft. Keys: part index, `part.group.question`. */
interface Edits {
  passage: Record<number, string>
  explanation: Record<number, string>
  /** Completion templates in editor form (gap chips), key `part.group`. */
  templates: Record<string, string>
  answers: Record<string, string>
}
const NO_EDITS: Edits = { passage: {}, explanation: {}, templates: {}, answers: {} }

/** Group kinds shown in the Word confirmation step, with the references labels. */
const KIND_LABEL: Record<GroupKind, string> = {
  MATCHING_HEADER: 'Matching Headings',
  TFNG: 'True / False / Not Given',
  YNNG: 'Yes / No / Not Given',
  MATCH_TABLE: 'Matching (table of letters)',
  DRAG_DROP: 'Drag & Drop (list of words)',
  FILL_BLANKS: 'Fill in the blanks',
  MULTI: 'Choose N letters',
  MCQ: 'Multiple choice',
}

export default function ExamImportPage() {
  const { t } = useT()
  const [skill, setSkill] = useState<ExamSkill>('READING')
  const [source, setSource] = useState<'json' | 'word'>('json')
  const [module, setModule] = useState<ExamModule>('BOTH')
  const [jsonFile, setJsonFile] = useState<File | null>(null)
  const [paperFile, setPaperFile] = useState<File | null>(null)
  const [keyFile, setKeyFile] = useState<File | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)

  // Word: first pass result, confirmed by the admin.
  const [docs, setDocs] = useState<{ paper: ArrayBuffer; key: ArrayBuffer } | null>(null)
  const [analysis, setAnalysis] = useState<ReadingDocxAnalysis | null>(null)
  const [partChoice, setPartChoice] = useState('1')
  const [kinds, setKinds] = useState<(GroupKind | null)[]>([])
  const [parserWarnings, setParserWarnings] = useState<ParserWarning[]>([])

  // Review.
  const [tests, setTests] = useState<ReferenceTest[] | null>(null)
  const [overrides, setOverrides] = useState<Record<string, QuestionType>>({})
  const [edits, setEdits] = useState<Edits>(NO_EDITS)
  const [draft, setDraft] = useState<ImportDraft | null>(null)
  const [target, setTarget] = useState<Target>('bank')
  const [setTitle, setSetTitle] = useState('')
  const [setId, setSetId] = useState('')
  const [version, setVersion] = useState('')
  const [confirmOriginal, setConfirmOriginal] = useState(false)
  const [allowDuplicate, setAllowDuplicate] = useState(false)
  const [duplicates, setDuplicates] = useState<{ part_number: number; title: string }[]>([])
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [checked, setChecked] = useState<{ signature: string; result: ImportResult } | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const fileErrorText = (e: unknown) =>
    e instanceof ImportFileError && KNOWN.fileError.has(e.code)
      ? t(`examImport.fileError.${e.code}` as MessageKey, e.params)
      : t('examImport.fileError.unknown')

  const convert = useAdminMutation(
    (v: { tests: ReferenceTest[]; overrides: Record<string, QuestionType> }) =>
      convertExamImport({ skill, module, parts: v.tests, type_overrides: v.overrides }),
    { onSuccess: (d) => setDraft(d) },
  )

  const reconvert = (nextTests: ReferenceTest[], nextOverrides: Record<string, QuestionType>) => {
    setTests(nextTests)
    setOverrides(nextOverrides)
    convert.mutate({ tests: nextTests, overrides: nextOverrides })
  }

  // Groups whose type the importer must not decide alone (blanks plus an option list) and the admin has not chosen yet.
  const pendingGroups = (analysis?.groups ?? []).flatMap((g, i) => (g.ambiguity && !kinds[i] ? [`${g.start}-${g.end}`] : []))

  async function readFiles() {
    setReadError(null)
    setReading(true)
    try {
      if (source === 'json') {
        if (!jsonFile) return setReadError(t('examImport.chooseFiles'))
        checkJsonFile(jsonFile)
        const parsed = parseReferenceJson(await jsonFile.text())
        setEdits(NO_EDITS)
        reconvert(parsed, {})
      } else {
        if (!paperFile || !keyFile) return setReadError(t('examImport.chooseFiles'))
        const [paper, key] = await Promise.all([paperFile.arrayBuffer(), keyFile.arrayBuffer()])
        checkDocx(paperFile.name, paper)
        checkDocx(keyFile.name, key)
        const a = await analyzeReadingDocx(paper)
        setDocs({ paper, key })
        setAnalysis(a)
        setPartChoice(String(a.partNumber ?? 1))
        // A group the importer cannot type on its own stays undecided until the admin chooses.
        setKinds(a.groups.map((g) => (g.ambiguity ? null : g.detected)))
      }
    } catch (e) {
      setReadError(fileErrorText(e))
    } finally {
      setReading(false)
    }
  }

  async function parseWord() {
    if (!docs || pendingGroups.length > 0) return
    setReadError(null)
    setReading(true)
    try {
      const part = Number(partChoice)
      const parsed = await parseReadingDocx(docs.paper, docs.key, { partNumber: part, kinds })
      setParserWarnings(parsed.warnings)
      setEdits(NO_EDITS)
      reconvert([toReferenceTest(parsed, part)], {})
    } catch (e) {
      setReadError(fileErrorText(e))
    } finally {
      setReading(false)
    }
  }

  function restart() {
    setDraft(null)
    setTests(null)
    setOverrides({})
    setEdits(NO_EDITS)
    setDocs(null)
    setAnalysis(null)
    setParserWarnings([])
    setResult(null)
    setChecked(null)
    setServerErrors({})
    setDuplicates([])
    setAllowDuplicate(false)
  }

  const upload = useAdminMutation(
    async (v: { index: number; file: File }) => {
      const media = await uploadAdminMedia({ kind: 'AUDIO', file: v.file, confirm_original: true })
      return { index: v.index, id: media.id }
    },
    {
      onSuccess: ({ index, id }) => {
        if (!tests) return
        reconvert(
          tests.map((test, i) => (i === index ? { ...test, audio_asset_id: id } : test)),
          overrides,
        )
      },
    },
  )

  // The explanation HTML comes from the key file; the server draft may echo it, else the reference test we sent.
  const explanationOf = (p: DraftPart) =>
    edits.explanation[p.index] ?? p.passage.explanation_html ?? (tests?.[p.index]?.explanation || null)

  const templateOf = (partIndex: number, g: DraftGroup) => edits.templates[`${partIndex}.${g.index}`]

  // Commit body from the reviewed draft (skipped groups and non-importable parts are left out).
  const importable = (draft?.parts ?? []).filter((p) => p.importable && p.groups.some((g) => !g.skipped))
  const body: CommitBody | null =
    draft && importable.length > 0
      ? {
          skill,
          module,
          confirm_original: true,
          mark_ready: true,
          allow_duplicate: allowDuplicate || undefined,
          target:
            target === 'bank'
              ? { mode: 'bank' }
              : target === 'new_set'
                ? { mode: 'new_set', title: setTitle.trim() || undefined }
                : { mode: 'existing_version', set_id: setId, version: Number(version) },
          parts: importable.map((p) => ({
            part_number: p.part_number,
            passage: {
              title: p.passage.title,
              body: edits.passage[p.index] ?? p.passage.body,
              transcript: p.passage.transcript,
              audio_asset_id: p.passage.audio_asset_id,
              explanation_html: explanationOf(p),
            },
            groups: p.groups
              .filter((g) => !g.skipped && g.question_type)
              .map((g) => ({
                question_type: g.question_type as QuestionType,
                title: g.title,
                instruction: g.instruction,
                payload: templateOf(p.index, g) === undefined ? g.payload : { ...g.payload, template: editorToTemplate(templateOf(p.index, g) as string) },
                questions: g.questions.map((q, qi) => {
                  const edited = edits.answers[`${p.index}.${g.index}.${qi}`]
                  return edited === undefined ? q : { ...q, answers: [{ value: edited, is_primary: true }] }
                }),
              })),
          })),
        }
      : null
  const signature = body ? JSON.stringify(body) : ''
  const targetReady = target === 'bank' || target === 'new_set' || (setId !== '' && version !== '')
  const canSubmit = !!body && confirmOriginal && targetReady

  const failure = (error: unknown) => {
    setChecked(null)
    setServerErrors(fieldErrors(error))
    if (isApiError(error) && apiReason(error) === 'import_duplicate') {
      const list = (error.data as { duplicates?: { part_number: number; title: string }[] } | undefined)?.duplicates ?? []
      setDuplicates(list)
    }
  }
  const check = useAdminMutation(
    () => commitExamImport({ ...(body as CommitBody), dry_run: true }),
    {
      onSuccess: (r) => {
        setDuplicates([])
        setServerErrors({})
        setChecked({ signature, result: r })
      },
      onError: failure,
    },
  )
  const commit = useAdminMutation(() => commitExamImport(body as CommitBody), {
    success: (r) => t('examImport.done.summary', { passages: r.created.passages, groups: r.created.groups, questions: r.created.questions }),
    onSuccess: (r) => setResult(r),
    onError: failure,
  })

  const sets = useQuery({
    queryKey: ['admin', 'exam-imports', 'sets', skill],
    queryFn: ({ signal }) => listAdminExamSets({ skill, per_page: 50 }, signal),
    enabled: target === 'existing_version',
  })
  const chosenSet = useQuery({
    queryKey: ['admin', 'exam-imports', 'set', setId],
    queryFn: ({ signal }) => getAdminExamSet(setId, signal),
    enabled: target === 'existing_version' && setId !== '',
  })
  const draftVersions = (chosenSet.data?.versions ?? []).filter((v) => v.status === 'DRAFT')

  const header = (
    <AdminPageHeader
      title={t('examImport.title')}
      description={t('examImport.description')}
      breadcrumb={[{ label: t('examImport.breadcrumbExams'), to: '/admin/exam-sets' }, { label: t('examImport.title') }]}
    />
  )

  if (result) {
    return (
      <div className="stack">
        <AdminSeo title={t('examImport.title')} />
        {header}
        <Alert tone="success" title={t('examImport.done.title')}>
          {t('examImport.done.summary', { passages: result.created.passages, groups: result.created.groups, questions: result.created.questions })}
          <br />
          {t('examImport.done.notPublished')}
        </Alert>
        <ul className="adm-rows">
          {result.exam_set && (
            <li>
              <Link to={`/admin/exam-sets/${result.exam_set.id}`}>{t('examImport.done.set', { title: result.exam_set.title })}</Link>
            </li>
          )}
          {result.passages.map((p) => (
            <li key={p.id}>
              <Link to={`/admin/question-bank/passages/${p.id}`}>{t('examImport.done.passage', { title: p.title })}</Link>
            </li>
          ))}
        </ul>
        <div className="adm-actions">
          <Button variant="secondary" onClick={restart}>
            {t('examImport.done.again')}
          </Button>
        </div>
      </div>
    )
  }

  // ---------- Step 1: choose the file ----------
  if (!draft) {
    const wordUnavailable = skill === 'LISTENING'
    const effectiveSource = wordUnavailable ? 'json' : source
    return (
      <div className="stack">
        <AdminSeo title={t('examImport.title')} />
        {header}
        <Card as="section" aria-labelledby="ei-source">
          <div className="stack">
            <h2 id="ei-source">{t('examImport.stepSource')}</h2>
            <RadioGroup
              legend={t('examImport.skill')}
              name="ei-skill"
              variant="pills"
              options={enumOptions(SKILLS, SKILL_KEY, t)}
              value={skill}
              disabled={!!analysis}
              onChange={(v) => setSkill(v as ExamSkill)}
            />
            <RadioGroup
              legend={t('examImport.source')}
              name="ei-source"
              options={[
                { value: 'json', label: t('examImport.sourceJson') },
                { value: 'word', label: t('examImport.sourceWord'), disabled: wordUnavailable },
              ]}
              value={effectiveSource}
              disabled={!!analysis}
              onChange={(v) => setSource(v as 'json' | 'word')}
            />
            {wordUnavailable && <p className="adm-note">{t('examImport.wordListeningUnavailable')}</p>}
            <Select
              id="ei-module"
              label={t('examImport.module')}
              options={enumOptions(MODULES, MODULE_KEY, t)}
              value={module}
              onChange={(e) => setModule(e.target.value as ExamModule)}
            />
            {effectiveSource === 'json' ? (
              <TextField
                id="ei-json"
                type="file"
                label={t('examImport.jsonFile')}
                hint={t('examImport.jsonFileHint')}
                accept=".json,application/json"
                onChange={(e) => setJsonFile(e.target.files?.[0] ?? null)}
              />
            ) : (
              <>
                <TextField
                  id="ei-paper"
                  type="file"
                  label={t('examImport.paperFile')}
                  hint={t('examImport.wordFileHint')}
                  accept=".docx"
                  disabled={!!analysis}
                  onChange={(e) => setPaperFile(e.target.files?.[0] ?? null)}
                />
                <TextField
                  id="ei-key"
                  type="file"
                  label={t('examImport.keyFile')}
                  accept=".docx"
                  disabled={!!analysis}
                  onChange={(e) => setKeyFile(e.target.files?.[0] ?? null)}
                />
              </>
            )}
            {readError && <Alert tone="error">{readError}</Alert>}
            {convert.isError && !readError && <Alert tone="error">{t('examImport.fileError.unknown')}</Alert>}
            {!analysis && (
              <div className="adm-actions">
                <Button onClick={() => void readFiles()} loading={reading || convert.isPending}>
                  {reading || convert.isPending ? t('examImport.reading') : t('examImport.read')}
                </Button>
              </div>
            )}
          </div>
        </Card>
        {analysis && (
          <Card as="section" aria-labelledby="ei-confirm">
            <div className="stack">
              <h2 id="ei-confirm">{t('examImport.confirmTitle')}</h2>
              <p className="adm-note">{t('examImport.confirmText')}</p>
              <Select
                id="ei-part"
                label={t('examImport.partNumber')}
                options={['1', '2', '3'].map((n) => ({ value: n, label: n }))}
                value={partChoice}
                onChange={(e) => setPartChoice(e.target.value)}
              />
              {analysis.groups.map((g, i) => (
                <div key={`${g.start}-${i}`} className="stack">
                  <p className="adm-note">
                    <strong>{t('examImport.groupLabel', { first: g.start, last: g.end })}</strong> {g.preview}
                  </p>
                  {g.ambiguity ? (
                    <div className="stack">
                      <p className="adm-note">{t('examImport.decide.intro', { count: g.ambiguity.options.length })}</p>
                      <p className="adm-note">{t('examImport.decide.optionsFound')}</p>
                      <OptionBoxes
                        label={t('examImport.decide.optionsFound')}
                        options={g.ambiguity.options.map((o) => ({ label: o.slice(0, o.indexOf('.')), text: o.slice(o.indexOf('.') + 1).trim() }))}
                      />
                      <RadioGroup
                        id={`ei-kind-${i}`}
                        name={`ei-kind-${i}`}
                        required
                        legend={t('examImport.decide.legend', { first: g.start, last: g.end })}
                        hint={`${t('examImport.decide.example')} ${t('examImport.decide.exampleFill')} ${t('examImport.decide.exampleDrag')}`}
                        options={[
                          { value: 'FILL_BLANKS', label: `${t('examImport.decide.fill')}. ${t('examImport.decide.fillHint')}` },
                          { value: 'DRAG_DROP', label: `${t('examImport.decide.drag')}. ${t('examImport.decide.dragHint')}` },
                        ]}
                        value={kinds[i] ?? ''}
                        onChange={(v) => setKinds((prev) => prev.map((k, j) => (j === i ? (v as GroupKind) : k)))}
                      />
                      <p className="adm-note">{t('examImport.decide.suggested', { type: KIND_LABEL[g.ambiguity.suggested] })}</p>
                    </div>
                  ) : (
                  <Select
                    id={`ei-kind-${i}`}
                    label={`${t('examImport.groupType')} (${t('examImport.groupLabel', { first: g.start, last: g.end })})`}
                    placeholder={t('examImport.typeNone')}
                    options={GROUP_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                    value={kinds[i] ?? ''}
                    onChange={(e) => setKinds((prev) => prev.map((k, j) => (j === i ? (e.target.value as GroupKind) : k)))}
                  />
                  )}
                </div>
              ))}
              {pendingGroups.length > 0 && (
                <p id="ei-pending" className="ei-flag" role="status">
                  <AlertTriangle size={14} aria-hidden="true" />
                  {t('examImport.decide.pending', { groups: pendingGroups.join(', ') })}
                </p>
              )}
              <div className="adm-actions">
                <Button onClick={() => void parseWord()} loading={reading || convert.isPending} disabled={pendingGroups.length > 0} aria-describedby={pendingGroups.length > 0 ? 'ei-pending' : undefined}>
                  {t('examImport.parse')}
                </Button>
                <Button variant="secondary" onClick={restart}>
                  {t('examImport.review.back')}
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    )
  }

  // ---------- Step 2: review and commit ----------
  const submitting = check.isPending || commit.isPending
  const stale = !!checked && checked.signature !== signature
  const errorEntries = Object.entries(serverErrors)

  return (
    <div className="stack">
      <AdminSeo title={t('examImport.title')} />
      {header}
      <h2>{t('examImport.review.heading')}</h2>
      {convert.isPending && (
        <p className="adm-note" role="status">
          {t('examImport.review.converting')}
        </p>
      )}
      {parserWarnings.length > 0 && (
        <Alert tone="warning" title={t('examImport.parserWarnings')}>
          <ul>
            {parserWarnings.map((w, i) => (
              <li key={i}>
                {KNOWN.parserWarning.has(w.code) ? t(`examImport.parserWarning.${w.code}` as MessageKey, w.params) : w.code}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      <IssueList issues={draft.issues} />
      {draft.parts.map((part) => (
        <PartReview
          key={part.index}
          part={part}
          skill={skill}
          confirmed={confirmOriginal}
          busy={convert.isPending || upload.isPending}
          passage={edits.passage[part.index] ?? part.passage.body ?? ''}
          explanation={explanationOf(part) ?? ''}
          templates={edits.templates}
          onTemplate={(groupIndex, v) => setEdits((e) => ({ ...e, templates: { ...e.templates, [`${part.index}.${groupIndex}`]: v } }))}
          answers={edits.answers}
          onPassage={(v) => setEdits((e) => ({ ...e, passage: { ...e.passage, [part.index]: v } }))}
          onExplanation={(v) => setEdits((e) => ({ ...e, explanation: { ...e.explanation, [part.index]: v } }))}
          onAnswer={(key, v) => setEdits((e) => ({ ...e, answers: { ...e.answers, [key]: v } }))}
          onType={(group, type) => {
            const prefix = `${part.index}.${group.index}.`
            setEdits((e) => ({ ...e, answers: Object.fromEntries(Object.entries(e.answers).filter(([k]) => !k.startsWith(prefix))) }))
            reconvert(tests ?? [], { ...overrides, [`${part.index}.${group.index}`]: type })
          }}
          onAudio={(file) => upload.mutate({ index: part.index, file })}
        />
      ))}

      <Card as="section" aria-labelledby="ei-target">
        <div className="stack">
          <h2 id="ei-target">{t('examImport.stepTarget')}</h2>
          <RadioGroup
            legend={t('examImport.target.legend')}
            name="ei-target"
            options={[
              { value: 'bank', label: t('examImport.target.bank') },
              { value: 'new_set', label: t('examImport.target.newSet') },
              { value: 'existing_version', label: t('examImport.target.existing') },
            ]}
            value={target}
            onChange={(v) => setTarget(v as Target)}
          />
          {target === 'new_set' && (
            <TextField
              id="ei-set-title"
              label={t('examImport.target.setTitle')}
              hint={t('examImport.target.setTitleHint')}
              maxLength={190}
              value={setTitle}
              error={serverErrors['target.title']}
              onChange={(e) => setSetTitle(e.target.value)}
            />
          )}
          {target === 'existing_version' && (
            <>
              <Select
                id="ei-set"
                label={t('examImport.target.set')}
                options={(sets.data?.data ?? []).map((s) => ({ value: s.id, label: s.title }))}
                value={setId}
                onChange={(e) => {
                  setSetId(e.target.value)
                  setVersion('')
                }}
              />
              {setId !== '' && (
                <Select
                  id="ei-version"
                  label={t('examImport.target.version')}
                  options={draftVersions.map((v) => ({ value: String(v.version), label: t('exams.versionN', { n: v.version }) }))}
                  value={version}
                  hint={chosenSet.data && draftVersions.length === 0 ? t('examImport.target.noDraft') : undefined}
                  onChange={(e) => setVersion(e.target.value)}
                />
              )}
            </>
          )}
          <Checkbox
            label={t('examImport.target.confirmOriginal')}
            checked={confirmOriginal}
            onChange={(e) => setConfirmOriginal(e.target.checked)}
          />
          {!body && <p className="adm-note">{t('examImport.target.noParts')}</p>}
        </div>
      </Card>

      {duplicates.length > 0 && (
        <Alert tone="warning" title={t('examImport.duplicateTitle')}>
          <ul>
            {duplicates.map((d) => (
              <li key={`${d.part_number}-${d.title}`}>{t('examImport.duplicateText', { part: d.part_number, title: d.title })}</li>
            ))}
          </ul>
          <Checkbox label={t('examImport.allowDuplicate')} checked={allowDuplicate} onChange={(e) => setAllowDuplicate(e.target.checked)} />
        </Alert>
      )}
      {errorEntries.length > 0 && (
        <Alert tone="error" title={t('examImport.validationTitle')}>
          <ul>
            {errorEntries.map(([path, message]) => (
              <li key={path}>
                <span className="adm-code">{path}</span> {message}
              </li>
            ))}
          </ul>
        </Alert>
      )}
      {checked && !stale && (
        <Alert tone="success">
          {t('examImport.checked', { passages: checked.result.created.passages, groups: checked.result.created.groups, questions: checked.result.created.questions })}
        </Alert>
      )}
      {stale && <Alert tone="info">{t('examImport.checkOutdated')}</Alert>}
      {!confirmOriginal && body && <p className="adm-note">{t('examImport.target.confirmRequired')}</p>}
      <div className="adm-actions">
        <Button variant="secondary" onClick={() => check.mutate()} loading={check.isPending} disabled={!canSubmit || submitting || convert.isPending || check.throttle.locked}>
          {check.isPending ? t('examImport.checking') : t('examImport.check')}
        </Button>
        <Button onClick={() => commit.mutate()} loading={commit.isPending} disabled={!canSubmit || !checked || stale || submitting || commit.throttle.locked}>
          {commit.isPending ? t('examImport.importing') : t('examImport.import')}
        </Button>
        <Button variant="ghost" onClick={restart}>
          {t('examImport.review.back')}
        </Button>
      </div>
    </div>
  )
}

function IssueList({ issues }: { issues: ImportIssue[] }) {
  const { t } = useT()
  if (issues.length === 0) return null
  return (
    <div className="stack">
      {SEVERITIES.map((severity) => {
        const items = issues.filter((i) => i.severity === severity)
        if (items.length === 0) return null
        const heading = `${t(`examImport.review.severity.${severity}` as MessageKey)} (${items.length})`
        const list = (
          <ul>
            {items.map((issue, i) => (
              <li key={`${issue.code}-${issue.path ?? ''}-${i}`}>
                {KNOWN.issue.has(issue.code) ? t(`examImport.issue.${issue.code}` as MessageKey, { message: '', ...issue.params }) : (issue.message ?? issue.code)}
                {issue.path && (
                  <>
                    {' '}
                    <span className="adm-code">{issue.path}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )
        // INFO is collapsed (design 3): ERROR and WARNING are shown open.
        return severity === 'INFO' ? (
          <details key={severity}>
            <summary>{heading}</summary>
            {list}
          </details>
        ) : (
          <Alert key={severity} tone={severity === 'ERROR' ? 'error' : 'warning'} title={heading}>
            {list}
          </Alert>
        )
      })}
    </div>
  )
}

/** Text with gaps (fill-blank, drag-drop) in TinyMCE; warns when a gap that still has an answer was deleted. */
function GapTemplateEditor({ id, title, value, onChange, answered }: { id: string; title: string; value: string; onChange: (v: string) => void; answered: boolean[] }) {
  const { t } = useT()
  const present = gapsIn(value)
  const removed = answered.flatMap((has, i) => (has && !present.has(i + 1) ? [i + 1] : []))
  return (
    <div className="stack">
      <TinyEditor id={id} label={t('examImport.review.templateEditor', { title })} hint={t('examImport.review.templateEditorHint')} value={value} onChange={onChange} rich />
      {removed.map((n) => (
        <Alert key={n} tone="warning">
          {t('examImport.review.gapRemoved', { n })}
        </Alert>
      ))}
    </div>
  )
}

interface PartReviewProps {
  part: DraftPart
  skill: ExamSkill
  confirmed: boolean
  busy: boolean
  passage: string
  explanation: string
  templates: Record<string, string>
  onTemplate: (groupIndex: number, value: string) => void
  answers: Record<string, string>
  onPassage: (value: string) => void
  onExplanation: (value: string) => void
  onAnswer: (key: string, value: string) => void
  onType: (group: DraftGroup, type: QuestionType) => void
  onAudio: (file: File) => void
}

function PartReview({ part, skill, confirmed, busy, passage, explanation, templates, onTemplate, answers, onPassage, onExplanation, onAnswer, onType, onAudio }: PartReviewProps) {
  const { t } = useT()
  const [file, setFile] = useState<File | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const firsts = firstNumbers(part)
  return (
    <Card as="section" aria-label={t('examImport.review.partHeading', { n: part.part_number, title: part.passage.title })}>
      <div className="stack">
        <h3>{t('examImport.review.partHeading', { n: part.part_number, title: part.passage.title })}</h3>
        {!part.importable && <Alert tone="error">{t('examImport.review.notImportable')}</Alert>}
        {part.duplicate && <Alert tone="warning">{t('examImport.review.duplicate', { title: part.duplicate.title })}</Alert>}
        <IssueList issues={part.issues} />
        {part.issues.length === 0 && <p className="adm-note">{t('examImport.review.noIssues')}</p>}

        {skill === 'LISTENING' && (
          <div className="stack">
            <h4>{t('examImport.review.audio')}</h4>
            {part.passage.audio_asset_id ? (
              <Badge tone="success">{t('examImport.review.audioAttached')}</Badge>
            ) : (
              <p className="adm-note">{t('examImport.review.audioNeeded')}</p>
            )}
            <TextField
              id={`ei-audio-${part.index}`}
              type="file"
              label={t('examImport.review.audioFile')}
              accept=".mp3,.m4a,audio/mpeg,audio/mp4"
              disabled={!confirmed}
              hint={confirmed ? undefined : t('examImport.review.audioConfirmFirst')}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <div className="adm-actions">
              <Button variant="secondary" disabled={!confirmed || !file || busy} onClick={() => file && onAudio(file)}>
                {t('examImport.review.audioUpload')}
              </Button>
            </div>
          </div>
        )}

        {skill === 'READING' && (
          <TinyEditor
            id={`ei-passage-${part.index}`}
            label={t('examImport.review.passageEditor')}
            hint={t('examImport.review.passageEditorHint')}
            value={passage}
            onChange={onPassage}
            rich
          />
        )}

        {skill === 'READING' && (
          <div className="stack">
            <div className="adm-actions">
              <Button variant="secondary" aria-expanded={previewing} aria-controls={`ei-preview-${part.index}`} onClick={() => setPreviewing((v) => !v)}>
                {previewing ? t('examImport.review.previewHide') : t('examImport.review.preview')}
              </Button>
            </div>
            <div id={`ei-preview-${part.index}`}>
              {previewing && (
                <PartPreview
                  part={part}
                  passage={passage}
                  templates={templates}
                  answers={answers}
                />
              )}
            </div>
          </div>
        )}

        <h4 id={`ei-groups-${part.index}`}>{t('examImport.review.groups')}</h4>
        <ul className="adm-rows" aria-labelledby={`ei-groups-${part.index}`}>
          {part.groups.map((g, gi) => (
            <li key={g.index} className="stack">
              <p>
                <strong>{g.title}</strong> ({t('examImport.review.colQuestions')}: {g.questions.length})
              </p>
              {g.skipped ? (
                <Badge tone="warning">{t('examImport.review.skipped')}</Badge>
              ) : (
                <Select
                  id={`ei-type-${part.index}-${g.index}`}
                  label={t('examImport.review.typeFor', { title: g.title })}
                  options={[...new Set([g.question_type, ...g.alternatives].filter((x): x is QuestionType => !!x))].map((q) => ({
                    value: q,
                    label: t(QUESTION_TYPE_KEY[q]),
                  }))}
                  value={g.question_type ?? ''}
                  disabled={busy}
                  onChange={(e) => onType(g, e.target.value as QuestionType)}
                />
              )}
              {typeof g.payload.template === 'string' && !g.skipped && (
                <GapTemplateEditor
                  id={`ei-template-${part.index}-${g.index}`}
                  title={g.title}
                  value={templates[`${part.index}.${g.index}`] ?? gapsToEditor(g.payload.template)}
                  onChange={(v) => onTemplate(g.index, v)}
                  answered={g.questions.map((q, i) => (answers[`${part.index}.${g.index}.${i}`] ?? q.answers.map((a) => a.value).join('')).trim() !== '')}
                />
              )}
              {!g.skipped && (
                <GroupReview
                  group={g}
                  idPrefix={`${part.index}.${g.index}`}
                  view={groupView(g, firsts[gi], answers, `${part.index}.${g.index}`, templates[`${part.index}.${g.index}`] === undefined ? undefined : editorToTemplate(templates[`${part.index}.${g.index}`]))}
                  onAnswer={onAnswer}
                />
              )}
            </li>
          ))}
        </ul>
        {skill === 'READING' && (
          <TinyEditor
            id={`ei-explanation-${part.index}`}
            label={t('examImport.review.explanationEditor')}
            hint={t('examImport.review.explanationEditorHint')}
            value={explanation}
            rich
            onChange={onExplanation}
          />
        )}
      </div>
    </Card>
  )
}
