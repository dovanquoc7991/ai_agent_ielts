import { useState, type ComponentType, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Checkbox, Select, TextField, Textarea } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { moveItem } from '../admin/reorder'
import { LIMITS, TRUE_FALSE_ANSWERS, type QuestionFamily, familyOf } from './families'
import {
  errorAt,
  newAnswer,
  newOption,
  newQuestion,
  withSelectCount,
  type FieldErrors,
  type GroupDraft,
  type OptionDraft,
  type QuestionDraft,
} from './groupDraft'
import { TRUE_FALSE_VALUE_KEY } from './labels'
import { MediaSelect } from './MediaSelect'
import { PositionPicker } from './PositionPicker'
import { TemplateField } from './TemplateField'
import './exams.css'

/**
 * One editor component per question-type FAMILY (never per type). `FamilyEditor` picks the component
 * from the type -> family map in `families.ts`; the group draft and its validation live in `groupDraft.ts`.
 */

export interface EditorProps {
  draft: GroupDraft
  onChange: (next: GroupDraft) => void
  /** Client and server errors keyed by the API field path (`questions.0.answers`). */
  errors: FieldErrors
  disabled: boolean
}

const fid = (path: string) => `grp-${path}`

/* ---------- Shared building blocks ---------- */

interface OptionsEditorProps {
  legend: string
  options: OptionDraft[]
  onChange: (next: OptionDraft[]) => void
  path: string
  range: { min: number; max: number }
  errors: FieldErrors
  disabled: boolean
}

function OptionsEditor({ legend, options, onChange, path, range, errors, disabled }: OptionsEditorProps) {
  const { t } = useT()
  const update = (i: number, patch: Partial<OptionDraft>) => onChange(options.map((o, k) => (k === i ? { ...o, ...patch } : o)))
  return (
    <fieldset className="adm-fieldset ex-options" disabled={disabled}>
      <legend>{legend}</legend>
      <ol className="ex-list">
        {options.map((o, i) => (
          <li key={o.uid} className="ex-option">
            <TextField
              id={fid(`${path}.${i}.label`)}
              fieldClassName="ex-option__label"
              label={t('bank.editor.optionLabel', { n: i + 1 })}
              maxLength={LIMITS.labelMax}
              value={o.label}
              error={errors[`${path}.${i}.label`]}
              onChange={(e) => update(i, { label: e.target.value })}
            />
            <TextField
              id={fid(`${path}.${i}.text`)}
              fieldClassName="ex-option__text"
              label={t('bank.editor.optionText', { n: i + 1 })}
              value={o.text}
              error={errors[`${path}.${i}.text`]}
              onChange={(e) => update(i, { text: e.target.value })}
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={t('bank.editor.removeOption', { n: i + 1 })}
              disabled={options.length <= range.min}
              onClick={() => onChange(options.filter((_, k) => k !== i))}
            >
              <Trash2 size={18} aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
      {errors[path] && (
        <p className="field__error" id={fid(path)} role="alert">
          {errors[path]}
        </p>
      )}
      <div className="adm-actions">
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Plus size={16} aria-hidden="true" />}
          disabled={options.length >= range.max}
          onClick={() => onChange([...options, newOption(options)])}
        >
          {t('bank.editor.addOption')}
        </Button>
        <span className="adm-note">{t('bank.editor.optionsRange', range)}</span>
      </div>
    </fieldset>
  )
}

/** A required choice among labels (single-choice, matching, multi-choice answers, word bank, diagram options). */
function LabelAnswer({
  label,
  labels,
  value,
  onChange,
  error,
  path,
  disabled,
}: {
  label: string
  labels: string[]
  value: string
  onChange: (value: string) => void
  error?: string
  path: string
  disabled: boolean
}) {
  const { t } = useT()
  const unique = Array.from(new Set(labels.map((l) => l.trim()).filter(Boolean)))
  if (value !== '' && !unique.includes(value)) unique.push(value)
  return (
    <Select
      id={fid(path)}
      label={label}
      disabled={disabled}
      placeholder={t('bank.editor.chooseAnswer')}
      error={error}
      value={value}
      options={unique.map((l) => ({ value: l, label: l }))}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/** Accepted alternatives of a text answer (completion, short answer, diagram without options). */
function AnswerAlternatives({
  q,
  onChange,
  path,
  error,
  disabled,
  wordLimit,
}: {
  q: QuestionDraft
  onChange: (patch: Partial<QuestionDraft>) => void
  path: string
  error?: string
  disabled: boolean
  wordLimit?: number
}) {
  const { t } = useT()
  const answers = q.answers
  const set = (next: typeof answers) => onChange({ answers: next })
  return (
    <fieldset className="adm-fieldset" disabled={disabled}>
      <legend>{t('bank.editor.acceptedAnswers')}</legend>
      <p className="adm-note">
        {t('bank.editor.answersHint')} {wordLimit !== undefined && t('bank.editor.wordLimitHint', { max: wordLimit })}
      </p>
      <ol className="ex-list">
        {answers.map((a, i) => (
          <li key={a.uid} className="ex-option">
            <TextField
              id={i === 0 ? fid(path) : undefined}
              fieldClassName="ex-option__text"
              label={t('bank.editor.answerN', { n: i + 1 })}
              value={a.value}
              onChange={(e) => set(answers.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))}
            />
            <Checkbox
              label={t('bank.editor.primary')}
              checked={a.is_primary}
              onChange={(e) => set(answers.map((x, k) => ({ ...x, is_primary: k === i ? e.target.checked : false })))}
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={t('bank.editor.removeAnswer', { n: i + 1 })}
              disabled={answers.length <= 1}
              onClick={() => set(answers.filter((_, k) => k !== i))}
            >
              <Trash2 size={18} aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <div>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Plus size={16} aria-hidden="true" />}
          disabled={answers.length >= LIMITS.answers.max}
          onClick={() => set([...answers, newAnswer()])}
        >
          {t('bank.editor.addAnswer')}
        </Button>
      </div>
    </fieldset>
  )
}

interface QuestionListProps extends EditorProps {
  /** The number of questions is fixed (multi-choice follows select_count; Writing and Speaking Part 2 have one). */
  lockCount?: boolean
  renderBody: (q: QuestionDraft, index: number, update: (patch: Partial<QuestionDraft>) => void) => ReactNode
}

function QuestionList({ draft, onChange, errors, disabled, lockCount, renderBody }: QuestionListProps) {
  const { t } = useT()
  const qs = draft.questions
  const setQs = (questions: QuestionDraft[]) => onChange({ ...draft, questions })
  const update = (i: number, patch: Partial<QuestionDraft>) => setQs(qs.map((q, k) => (k === i ? { ...q, ...patch } : q)))
  const listError = errors.questions
  return (
    <section aria-labelledby="grp-questions-h" className="stack">
      <h2 id="grp-questions-h" className="ex-h">
        {t('bank.editor.questions')}
      </h2>
      {listError && (
        <p className="field__error" id={fid('questions')} role="alert">
          {listError}
        </p>
      )}
      <ol className="ex-questions">
        {qs.map((q, i) => (
          <li key={q.uid}>
            <Card padding="md" as="section" aria-label={t('bank.editor.question', { n: i + 1 })}>
              <div className="ex-q__head">
                <h3>{t('bank.editor.question', { n: i + 1 })}</h3>
                {!lockCount && (
                  <div className="adm-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      aria-label={t('bank.editor.moveUp', { n: i + 1 })}
                      disabled={disabled || i === 0}
                      onClick={() => setQs(moveItem(qs, i, i - 1))}
                    >
                      <ArrowUp size={18} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      aria-label={t('bank.editor.moveDown', { n: i + 1 })}
                      disabled={disabled || i === qs.length - 1}
                      onClick={() => setQs(moveItem(qs, i, i + 1))}
                    >
                      <ArrowDown size={18} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      aria-label={t('bank.editor.removeQuestion', { n: i + 1 })}
                      disabled={disabled || qs.length <= 1}
                      onClick={() => setQs(qs.filter((_, k) => k !== i))}
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
              <div className="stack">
                {renderBody(q, i, (patch) => update(i, patch))}
                <TextField
                  id={fid(`questions.${i}.marks`)}
                  fieldClassName="ex-q__marks"
                  label={t('bank.editor.marks')}
                  inputMode="numeric"
                  disabled={disabled}
                  value={q.marks}
                  error={errors[`questions.${i}.marks`]}
                  onChange={(e) => update(i, { marks: e.target.value })}
                />
                <details className="ex-more">
                  <summary>{t('bank.editor.moreOptions')}</summary>
                  <div className="stack">
                    <TextField
                      id={fid(`questions.${i}.slot_label`)}
                      label={t('bank.editor.slotLabel')}
                      hint={t('bank.editor.slotLabelHint')}
                      disabled={disabled}
                      value={q.slotLabel}
                      error={errors[`questions.${i}.slot_label`]}
                      onChange={(e) => update(i, { slotLabel: e.target.value })}
                    />
                    <Textarea
                      id={fid(`questions.${i}.explanation.en`)}
                      label={t('bank.editor.explanationEn')}
                      rows={2}
                      disabled={disabled}
                      value={q.explanationEn}
                      onChange={(e) => update(i, { explanationEn: e.target.value })}
                    />
                    <Textarea
                      id={fid(`questions.${i}.explanation.vi`)}
                      label={t('bank.editor.explanationVi')}
                      rows={2}
                      disabled={disabled}
                      value={q.explanationVi}
                      onChange={(e) => update(i, { explanationVi: e.target.value })}
                    />
                  </div>
                </details>
              </div>
            </Card>
          </li>
        ))}
      </ol>
      {!lockCount && (
        <div>
          <Button
            variant="secondary"
            leftIcon={<Plus size={16} aria-hidden="true" />}
            disabled={disabled || qs.length >= LIMITS.maxQuestions}
            onClick={() => setQs([...qs, newQuestion(draft.questionType)])}
          >
            {t('bank.editor.addQuestion')}
          </Button>
        </div>
      )}
    </section>
  )
}

const labelsOf = (options: OptionDraft[]) => options.map((o) => o.label)

/* ---------- The eight family editors ---------- */

function SingleChoiceEditor(props: EditorProps) {
  const { t } = useT()
  const { errors, disabled } = props
  return (
    <QuestionList
      {...props}
      renderBody={(q, i, update) => (
        <>
          <Textarea
            id={fid(`questions.${i}.payload.prompt`)}
            label={t('bank.editor.prompt')}
            rows={2}
            disabled={disabled}
            value={q.prompt}
            error={errors[`questions.${i}.payload.prompt`]}
            onChange={(e) => update({ prompt: e.target.value })}
          />
          <OptionsEditor
            legend={t('bank.editor.options')}
            options={q.options}
            onChange={(options) => update({ options })}
            path={`questions.${i}.payload.options`}
            range={LIMITS.singleOptions}
            errors={errors}
            disabled={disabled}
          />
          <LabelAnswer
            label={t('bank.editor.correctAnswer')}
            labels={labelsOf(q.options)}
            value={q.answers[0]?.value ?? ''}
            path={`questions.${i}.answers`}
            error={errorAt(errors, `questions.${i}.answers`)}
            disabled={disabled}
            onChange={(value) => update({ answers: [newAnswer(value)] })}
          />
        </>
      )}
    />
  )
}

function MultiChoiceEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, onChange, errors, disabled } = props
  return (
    <>
      <fieldset className="adm-fieldset" disabled={disabled}>
        <legend>{t('bank.editor.sharedQuestion')}</legend>
        <Textarea
          id={fid('payload.prompt')}
          label={t('bank.editor.prompt')}
          rows={2}
          value={draft.prompt}
          error={errors['payload.prompt']}
          onChange={(e) => onChange({ ...draft, prompt: e.target.value })}
        />
        <TextField
          id={fid('payload.select_count')}
          fieldClassName="ex-q__marks"
          label={t('bank.editor.selectCount')}
          hint={t('bank.editor.selectCountHint')}
          inputMode="numeric"
          value={draft.selectCount}
          error={errors['payload.select_count']}
          onChange={(e) => onChange(withSelectCount(draft, e.target.value))}
        />
      </fieldset>
      <OptionsEditor
        legend={t('bank.editor.options')}
        options={draft.options}
        onChange={(options) => onChange({ ...draft, options })}
        path="payload.options"
        range={LIMITS.multiOptions}
        errors={errors}
        disabled={disabled}
      />
      <QuestionList
        {...props}
        lockCount
        renderBody={(q, i, update) => (
          <LabelAnswer
            label={t('bank.editor.correctAnswerN', { n: i + 1 })}
            labels={labelsOf(draft.options)}
            value={q.answers[0]?.value ?? ''}
            path={`questions.${i}.answers`}
            error={errorAt(errors, `questions.${i}.answers`)}
            disabled={disabled}
            onChange={(value) => update({ answers: [newAnswer(value)] })}
          />
        )}
      />
    </>
  )
}

function TrueFalseEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, errors, disabled } = props
  const values = TRUE_FALSE_ANSWERS[draft.questionType as keyof typeof TRUE_FALSE_ANSWERS] ?? TRUE_FALSE_ANSWERS.TRUE_FALSE_NOT_GIVEN
  return (
    <QuestionList
      {...props}
      renderBody={(q, i, update) => (
        <>
          <Textarea
            id={fid(`questions.${i}.payload.statement`)}
            label={t('bank.editor.statement')}
            rows={2}
            disabled={disabled}
            value={q.prompt}
            error={errors[`questions.${i}.payload.statement`]}
            onChange={(e) => update({ prompt: e.target.value })}
          />
          <Select
            id={fid(`questions.${i}.answers`)}
            label={t('bank.editor.correctAnswer')}
            disabled={disabled}
            placeholder={t('bank.editor.chooseAnswer')}
            error={errorAt(errors, `questions.${i}.answers`)}
            value={q.answers[0]?.value ?? ''}
            options={values.map((v) => ({ value: v, label: t(TRUE_FALSE_VALUE_KEY[v]) }))}
            onChange={(e) => update({ answers: [newAnswer(e.target.value)] })}
          />
        </>
      )}
    />
  )
}

function MatchingEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, onChange, errors, disabled } = props
  return (
    <>
      <OptionsEditor
        legend={t('bank.editor.matchingOptions')}
        options={draft.options}
        onChange={(options) => onChange({ ...draft, options })}
        path="payload.options"
        range={LIMITS.matchingOptions}
        errors={errors}
        disabled={disabled}
      />
      <fieldset className="adm-fieldset" disabled={disabled}>
        <legend>{t('bank.editor.headings')}</legend>
        <div className="adm-grid2">
          <TextField
            id={fid('payload.items_heading')}
            label={t('bank.editor.itemsHeading')}
            hint={t('bank.editor.itemsHeadingHint', { max: LIMITS.heading })}
            maxLength={LIMITS.heading}
            value={draft.itemsHeading}
            error={errors['payload.items_heading']}
            onChange={(e) => onChange({ ...draft, itemsHeading: e.target.value })}
          />
          <TextField
            id={fid('payload.options_heading')}
            label={t('bank.editor.optionsHeading')}
            hint={t('bank.editor.optionsHeadingHint', { max: LIMITS.heading })}
            maxLength={LIMITS.heading}
            value={draft.optionsHeading}
            error={errors['payload.options_heading']}
            onChange={(e) => onChange({ ...draft, optionsHeading: e.target.value })}
          />
        </div>
      </fieldset>
      <Checkbox
        label={t('bank.editor.optionsReusable')}
        description={t('bank.editor.optionsReusableHint')}
        disabled={disabled}
        checked={draft.optionsReusable}
        onChange={(e) => onChange({ ...draft, optionsReusable: e.target.checked })}
      />
      <QuestionList
        {...props}
        renderBody={(q, i, update) => (
          <>
            <TextField
              id={fid(`questions.${i}.payload.prompt`)}
              label={t('bank.editor.matchingItem')}
              disabled={disabled}
              value={q.prompt}
              error={errors[`questions.${i}.payload.prompt`]}
              onChange={(e) => update({ prompt: e.target.value })}
            />
            <LabelAnswer
              label={t('bank.editor.correctAnswer')}
              labels={labelsOf(draft.options)}
              value={q.answers[0]?.value ?? ''}
              path={`questions.${i}.answers`}
              error={errorAt(errors, `questions.${i}.answers`)}
              disabled={disabled}
              onChange={(value) => update({ answers: [newAnswer(value)] })}
            />
          </>
        )}
      />
    </>
  )
}

/** Completion and diagram share the answer part: a bank/option label, or typed alternatives within a word limit. */
function BankOrTypedAnswer({
  q,
  i,
  update,
  bank,
  maxWords,
  errors,
  disabled,
}: {
  q: QuestionDraft
  i: number
  update: (patch: Partial<QuestionDraft>) => void
  bank: OptionDraft[]
  maxWords: string
  errors: FieldErrors
  disabled: boolean
}) {
  const { t } = useT()
  const path = `questions.${i}.answers`
  if (bank.length > 0) {
    return (
      <LabelAnswer
        label={t('bank.editor.correctAnswer')}
        labels={labelsOf(bank)}
        value={q.answers[0]?.value ?? ''}
        path={path}
        error={errorAt(errors, path)}
        disabled={disabled}
        onChange={(value) => update({ answers: [newAnswer(value)] })}
      />
    )
  }
  const limit = Number.parseInt(maxWords, 10)
  return (
    <AnswerAlternatives
      q={q}
      onChange={update}
      path={path}
      error={errorAt(errors, path)}
      disabled={disabled}
      wordLimit={Number.isInteger(limit) ? limit : undefined}
    />
  )
}

function CompletionEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, onChange, errors, disabled } = props
  const hasBank = draft.wordBank.length > 0
  return (
    <>
      <fieldset className="adm-fieldset" disabled={disabled}>
        <legend>{t('bank.editor.completionSettings')}</legend>
        <TemplateField
          id={fid('payload.template')}
          value={draft.template}
          questionCount={draft.questions.length}
          error={errors['payload.template']}
          onChange={(template) => onChange({ ...draft, template })}
        />
        <Checkbox
          label={t('bank.editor.useWordBank')}
          checked={hasBank}
          onChange={(e) =>
            onChange({
              ...draft,
              maxWords: e.target.checked ? '' : draft.maxWords,
              wordBank: e.target.checked ? [newOption([]), newOption([{ label: 'A' }])] : [],
              questions: draft.questions.map((q) => ({ ...q, answers: [newAnswer()] })),
            })
          }
        />
        {!hasBank && (
          <TextField
            id={fid('payload.max_words')}
            fieldClassName="ex-q__marks"
            label={t('bank.editor.maxWords')}
            hint={t('bank.editor.maxWordsHint')}
            inputMode="numeric"
            value={draft.maxWords}
            error={errors['payload.max_words']}
            onChange={(e) => onChange({ ...draft, maxWords: e.target.value })}
          />
        )}
      </fieldset>
      {hasBank && (
        <OptionsEditor
          legend={t('bank.editor.wordBank')}
          options={draft.wordBank}
          onChange={(wordBank) => onChange({ ...draft, wordBank })}
          path="payload.word_bank"
          range={LIMITS.wordBank}
          errors={errors}
          disabled={disabled}
        />
      )}
      <QuestionList
        {...props}
        renderBody={(q, i, update) => (
          <>
            <TextField
              id={fid(`questions.${i}.payload.prompt`)}
              label={t('bank.editor.promptCompletion')}
              hint={t('bank.editor.promptCompletionHint')}
              disabled={disabled}
              value={q.prompt}
              error={errors[`questions.${i}.payload.prompt`]}
              onChange={(e) => update({ prompt: e.target.value })}
            />
            <BankOrTypedAnswer q={q} i={i} update={update} bank={draft.wordBank} maxWords={draft.maxWords} errors={errors} disabled={disabled} />
          </>
        )}
      />
    </>
  )
}

function DiagramEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, onChange, errors, disabled } = props
  const hasOptions = draft.options.length > 0
  const [picked, setPicked] = useState(0)
  const selected = Math.min(picked, draft.questions.length - 1)
  const setPosition = (i: number, x: string, y: string) =>
    onChange({ ...draft, questions: draft.questions.map((q, k) => (k === i ? { ...q, x, y } : q)) })
  return (
    <>
      <fieldset className="adm-fieldset" disabled={disabled}>
        <legend>{t('bank.editor.diagramSettings')}</legend>
        <MediaSelect
          id={fid('payload.image_asset_id')}
          label={t('bank.editor.diagramImage')}
          kinds={['IMAGE', 'DIAGRAM']}
          required
          disabled={disabled}
          value={draft.imageAssetId}
          error={errors['payload.image_asset_id']}
          onChange={(imageAssetId) => onChange({ ...draft, imageAssetId })}
        />
        <Checkbox
          label={t('bank.editor.useLabelOptions')}
          checked={hasOptions}
          onChange={(e) =>
            onChange({
              ...draft,
              maxWords: e.target.checked ? '' : draft.maxWords,
              options: e.target.checked ? [newOption([]), newOption([{ label: 'A' }])] : [],
              questions: draft.questions.map((q) => ({ ...q, answers: [newAnswer()] })),
            })
          }
        />
        {!hasOptions && (
          <TextField
            id={fid('payload.max_words')}
            fieldClassName="ex-q__marks"
            label={t('bank.editor.maxWords')}
            inputMode="numeric"
            value={draft.maxWords}
            error={errors['payload.max_words']}
            onChange={(e) => onChange({ ...draft, maxWords: e.target.value })}
          />
        )}
      </fieldset>
      {hasOptions && (
        <OptionsEditor
          legend={t('bank.editor.labelOptions')}
          options={draft.options}
          onChange={(options) => onChange({ ...draft, options })}
          path="payload.options"
          range={LIMITS.matchingOptions}
          errors={errors}
          disabled={disabled}
        />
      )}
      {draft.imageAssetId !== '' && (
        <PositionPicker
          imageAssetId={draft.imageAssetId}
          questions={draft.questions}
          selected={selected}
          onSelect={setPicked}
          onPlace={setPosition}
          disabled={disabled}
        />
      )}
      <QuestionList
        {...props}
        renderBody={(q, i, update) => (
          <>
            <TextField
              id={fid(`questions.${i}.payload.prompt`)}
              label={t('bank.editor.diagramPrompt')}
              disabled={disabled}
              value={q.prompt}
              error={errors[`questions.${i}.payload.prompt`]}
              onChange={(e) => update({ prompt: e.target.value })}
            />
            <TextField
              id={fid(`questions.${i}.payload.marker`)}
              label={t('bank.editor.marker')}
              hint={t('bank.editor.markerHint')}
              disabled={disabled}
              value={q.marker}
              error={errors[`questions.${i}.payload.marker`]}
              onChange={(e) => update({ marker: e.target.value })}
            />
            <fieldset className="adm-fieldset" disabled={disabled} onFocus={() => setPicked(i)}>
              <legend>{t('bank.editor.position')}</legend>
              <p className="adm-note">{t('bank.editor.positionHint')}</p>
              <div className="ex-pos">
                <TextField
                  id={fid(`questions.${i}.payload.x`)}
                  label={t('bank.editor.positionX')}
                  inputMode="decimal"
                  value={q.x}
                  error={errors[`questions.${i}.payload.x`]}
                  onChange={(e) => update({ x: e.target.value })}
                />
                <TextField
                  id={fid(`questions.${i}.payload.y`)}
                  label={t('bank.editor.positionY')}
                  inputMode="decimal"
                  value={q.y}
                  error={errors[`questions.${i}.payload.y`]}
                  onChange={(e) => update({ y: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('bank.editor.positionClearN', { n: i + 1 })}
                  disabled={q.x === '' && q.y === ''}
                  onClick={() => update({ x: '', y: '' })}
                >
                  {t('bank.editor.positionClear')}
                </Button>
              </div>
            </fieldset>
            <BankOrTypedAnswer q={q} i={i} update={update} bank={draft.options} maxWords={draft.maxWords} errors={errors} disabled={disabled} />
          </>
        )}
      />
    </>
  )
}

function WritingEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, onChange, errors, disabled } = props
  const task1 = draft.questionType !== 'WRITING_TASK_2'
  return (
    <>
      <fieldset className="adm-fieldset" disabled={disabled}>
        <legend>{t('bank.editor.writingSettings')}</legend>
        <TextField
          id={fid('payload.min_words')}
          fieldClassName="ex-q__marks"
          label={t('bank.editor.minWords')}
          inputMode="numeric"
          value={draft.minWords}
          error={errors['payload.min_words']}
          onChange={(e) => onChange({ ...draft, minWords: e.target.value })}
        />
        {task1 && (
          <MediaSelect
            id={fid('payload.image_asset_id')}
            label={t('bank.editor.taskImage')}
            kinds={['IMAGE', 'DIAGRAM']}
            disabled={disabled}
            value={draft.imageAssetId}
            error={errors['payload.image_asset_id']}
            onChange={(imageAssetId) => onChange({ ...draft, imageAssetId })}
          />
        )}
      </fieldset>
      <p className="adm-note">{t('bank.editor.rubricNote')}</p>
      <QuestionList
        {...props}
        lockCount
        renderBody={(q, i, update) => (
          <Textarea
            id={fid(`questions.${i}.payload.prompt`)}
            label={t('bank.editor.taskPrompt')}
            rows={5}
            disabled={disabled}
            value={q.prompt}
            error={errors[`questions.${i}.payload.prompt`]}
            onChange={(e) => update({ prompt: e.target.value })}
          />
        )}
      />
    </>
  )
}

function SpeakingEditor(props: EditorProps) {
  const { t } = useT()
  const { draft, onChange, errors, disabled } = props
  const part2 = draft.questionType === 'SPEAKING_PART_2'
  return (
    <>
      <TextField
        id={fid('payload.topic')}
        label={t('bank.editor.topic')}
        disabled={disabled}
        value={draft.topic}
        error={errors['payload.topic']}
        onChange={(e) => onChange({ ...draft, topic: e.target.value })}
      />
      <p className="adm-note">{t('bank.editor.rubricNote')}</p>
      <QuestionList
        {...props}
        lockCount={part2}
        renderBody={(q, i, update) => (
          <>
            <Textarea
              id={fid(`questions.${i}.payload.prompt`)}
              label={part2 ? t('bank.editor.cueCard') : t('bank.editor.speakingPrompt')}
              rows={3}
              disabled={disabled}
              value={q.prompt}
              error={errors[`questions.${i}.payload.prompt`]}
              onChange={(e) => update({ prompt: e.target.value })}
            />
            <TextField
              id={fid(`questions.${i}.payload.response_seconds`)}
              fieldClassName="ex-q__marks"
              label={t('bank.editor.responseSeconds')}
              inputMode="numeric"
              disabled={disabled}
              value={q.responseSeconds}
              error={errors[`questions.${i}.payload.response_seconds`]}
              onChange={(e) => update({ responseSeconds: e.target.value })}
            />
            {part2 && (
              <>
                <TextField
                  id={fid(`questions.${i}.payload.prep_seconds`)}
                  fieldClassName="ex-q__marks"
                  label={t('bank.editor.prepSeconds')}
                  inputMode="numeric"
                  disabled={disabled}
                  value={q.prepSeconds}
                  error={errors[`questions.${i}.payload.prep_seconds`]}
                  onChange={(e) => update({ prepSeconds: e.target.value })}
                />
                <fieldset className="adm-fieldset" disabled={disabled}>
                  <legend>{t('bank.editor.bullets')}</legend>
                  <ol className="ex-list">
                    {q.bullets.map((b, k) => (
                      <li key={k} className="ex-option">
                        <TextField
                          fieldClassName="ex-option__text"
                          label={t('bank.editor.bulletN', { n: k + 1 })}
                          value={b}
                          onChange={(e) => update({ bullets: q.bullets.map((x, m) => (m === k ? e.target.value : x)) })}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={t('bank.editor.removeBullet', { n: k + 1 })}
                          onClick={() => update({ bullets: q.bullets.filter((_, m) => m !== k) })}
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ol>
                  {errors[`questions.${i}.payload.bullets`] && (
                    <p className="field__error" role="alert">
                      {errors[`questions.${i}.payload.bullets`]}
                    </p>
                  )}
                  <div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Plus size={16} aria-hidden="true" />}
                      disabled={q.bullets.length >= LIMITS.bullets}
                      onClick={() => update({ bullets: [...q.bullets, ''] })}
                    >
                      {t('bank.editor.addBullet')}
                    </Button>
                  </div>
                </fieldset>
              </>
            )}
          </>
        )}
      />
    </>
  )
}

/** Type -> family -> editor. Adding a question type is a data change in `families.ts`, not a new component. */
const EDITORS: Record<QuestionFamily, ComponentType<EditorProps>> = {
  singleChoice: SingleChoiceEditor,
  multiChoice: MultiChoiceEditor,
  trueFalse: TrueFalseEditor,
  matching: MatchingEditor,
  completion: CompletionEditor,
  diagram: DiagramEditor,
  writing: WritingEditor,
  speaking: SpeakingEditor,
}

export function FamilyEditor(props: EditorProps) {
  const Editor = EDITORS[familyOf(props.draft.questionType)]
  return <Editor {...props} />
}
