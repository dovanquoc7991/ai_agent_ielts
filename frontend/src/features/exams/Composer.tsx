import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { ExamSkill, VersionGroupRef, VersionPassageRef } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Select, TextField, Textarea } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { newUid } from '../admin/packageForm'
import { moveItem } from '../admin/reorder'
import { GroupPickerDialog, PassagePickerDialog } from './BankPickerDialog'
import { ConfigEditor } from './ConfigEditor'
import {
  LIMITS_COMPOSER,
  newPart,
  newSection,
  errorsUnder,
  numberItems,
  type ItemDraft,
  type PartDraft,
  type SectionDraft,
  type VersionDraft,
  type VersionErrors,
} from './composerDraft'
import { SKILLS, hasPassage } from './families'
import { QUESTION_TYPE_KEY, SKILL_KEY, enumOptions } from './labels'
import { ContentStatusBadge } from './shared'
import './exams.css'

interface Props {
  draft: VersionDraft
  onChange: (next: VersionDraft) => void
  errors: VersionErrors
  /** Published and archived versions are immutable: the composition is shown but cannot change. */
  readOnly: boolean
  /** The set's skill; null for a Full Mock set (any skill per section). */
  setSkill: ExamSkill | null
}

type Picker = { kind: 'passage'; s: number; p: number } | { kind: 'group'; s: number; p: number } | null

/** Sections -> parts -> items. Items and passages reference bank rows; nothing is copied. */
export function Composer({ draft, onChange, errors, readOnly, setSkill }: Props) {
  const { t } = useT()
  const [picker, setPicker] = useState<Picker>(null)
  const [announce, setAnnounce] = useState('')
  const sections = draft.sections
  const setSections = (next: SectionDraft[]) => onChange({ ...draft, sections: next })
  const patchSection = (s: number, patch: Partial<SectionDraft>) => setSections(sections.map((x, i) => (i === s ? { ...x, ...patch } : x)))
  const patchPart = (s: number, p: number, patch: Partial<PartDraft>) =>
    patchSection(s, { parts: sections[s].parts.map((x, i) => (i === p ? { ...x, ...patch } : x)) })

  const addSection = () => {
    const skill = setSkill ?? 'LISTENING'
    setSections([...sections, newSection(skill, t(SKILL_KEY[skill]), t('exams.composer.partDefault', { n: 1 }))])
  }
  const move = <T,>(list: T[], from: number, dir: -1 | 1, apply: (next: T[]) => void, label: string) => {
    apply(moveItem(list, from, from + dir))
    setAnnounce(t('exams.composer.moved', { what: label, n: from + dir + 1, total: list.length }))
  }

  const pickedSection = picker ? sections[picker.s] : undefined
  return (
    <section className="stack" aria-labelledby="ex-composition-h">
      <h2 id="ex-composition-h" className="ex-h">
        {t('exams.composer.title')}
      </h2>
      {errors.sections && <p className="field__error" role="alert">{errors.sections}</p>}
      {sections.length === 0 && <p className="adm-note">{t('exams.composer.empty')}</p>}
      <ol className="ex-sections">
        {sections.map((section, s) => {
          const numbers = numberItems(section)
          return (
            <li key={section.uid} id={`ex-section-${s}`} tabIndex={-1}>
              <Card padding="lg" as="section" aria-label={t('exams.composer.sectionN', { n: s + 1 })}>
                <div className="ex-q__head">
                  <h3>{t('exams.composer.sectionN', { n: s + 1 })}</h3>
                  {!readOnly && (
                    <div className="adm-actions">
                      <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.moveSectionUp', { n: s + 1 })} disabled={s === 0} onClick={() => move(sections, s, -1, setSections, t('exams.composer.section'))}>
                        <ArrowUp size={18} aria-hidden="true" />
                      </Button>
                      <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.moveSectionDown', { n: s + 1 })} disabled={s === sections.length - 1} onClick={() => move(sections, s, 1, setSections, t('exams.composer.section'))}>
                        <ArrowDown size={18} aria-hidden="true" />
                      </Button>
                      <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.removeSection', { n: s + 1 })} onClick={() => setSections(sections.filter((_, i) => i !== s))}>
                        <Trash2 size={18} aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
                <div className="stack">
                  <div className="adm-grid2">
                    <Select
                      id={`ex-section-${s}-skill`}
                      label={t('bank.col.skill')}
                      disabled={readOnly || setSkill !== null}
                      placeholder={t('bank.editor.choose')}
                      options={enumOptions(setSkill ? [setSkill] : SKILLS, SKILL_KEY, t)}
                      value={section.skill}
                      error={errors[`sections.${s}.skill`]}
                      onChange={(e) => patchSection(s, { skill: e.target.value as ExamSkill })}
                    />
                    <TextField
                      id={`ex-section-${s}-title`}
                      label={t('exams.composer.sectionTitle')}
                      disabled={readOnly}
                      value={section.title}
                      error={errors[`sections.${s}.title`]}
                      onChange={(e) => patchSection(s, { title: e.target.value })}
                    />
                  </div>
                  <details className="ex-more">
                    <summary>{t('exams.composer.sectionConfig')}</summary>
                    <p className="adm-note">{t('exams.composer.sectionConfigHint')}</p>
                    <ConfigEditor
                      idPrefix={`ex-section-${s}-cfg`}
                      value={section.config}
                      onChange={(config) => patchSection(s, { config })}
                      errors={errorsUnder(errors, `sections.${s}.config.`)}
                      disabled={readOnly}
                    />
                  </details>
                  {errors[`sections.${s}.parts`] && <p className="field__error" role="alert">{errors[`sections.${s}.parts`]}</p>}
                  <ol className="ex-parts">
                    {section.parts.map((part, p) => (
                      <li key={part.uid} id={`ex-part-${s}-${p}`} tabIndex={-1}>
                        <div className="ex-part">
                          <div className="ex-q__head">
                            <h4>{t('exams.composer.partN', { n: p + 1 })}</h4>
                            {!readOnly && (
                              <div className="adm-actions">
                                <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.movePartUp', { n: p + 1, s: s + 1 })} disabled={p === 0} onClick={() => move(section.parts, p, -1, (parts) => patchSection(s, { parts }), t('exams.composer.part'))}>
                                  <ArrowUp size={18} aria-hidden="true" />
                                </Button>
                                <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.movePartDown', { n: p + 1, s: s + 1 })} disabled={p === section.parts.length - 1} onClick={() => move(section.parts, p, 1, (parts) => patchSection(s, { parts }), t('exams.composer.part'))}>
                                  <ArrowDown size={18} aria-hidden="true" />
                                </Button>
                                <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.removePart', { n: p + 1, s: s + 1 })} onClick={() => patchSection(s, { parts: section.parts.filter((_, i) => i !== p) })}>
                                  <Trash2 size={18} aria-hidden="true" />
                                </Button>
                              </div>
                            )}
                          </div>
                          <div className="stack">
                            <TextField
                              id={`ex-part-${s}-${p}-label`}
                              label={t('exams.composer.partLabel')}
                              maxLength={LIMITS_COMPOSER.partLabel}
                              disabled={readOnly}
                              value={part.label}
                              error={errors[`sections.${s}.parts.${p}.label`]}
                              onChange={(e) => patchPart(s, p, { label: e.target.value })}
                            />
                            <Textarea
                              id={`ex-part-${s}-${p}-instruction`}
                              label={t('exams.composer.partInstruction')}
                              rows={2}
                              disabled={readOnly}
                              value={part.instruction}
                              error={errors[`sections.${s}.parts.${p}.instruction`]}
                              onChange={(e) => patchPart(s, p, { instruction: e.target.value })}
                            />
                            {hasPassage(section.skill) && (
                              <PassageRow
                                passage={part.passage}
                                error={errors[`sections.${s}.parts.${p}.passage_id`]}
                                readOnly={readOnly}
                                onPick={() => setPicker({ kind: 'passage', s, p })}
                                onClear={() => patchPart(s, p, { passage: null })}
                              />
                            )}
                            {errors[`sections.${s}.parts.${p}.items`] && <p className="field__error" role="alert">{errors[`sections.${s}.parts.${p}.items`]}</p>}
                            <ol className="ex-items" aria-label={t('exams.composer.itemsOf', { n: p + 1 })}>
                              {part.items.map((item, k) => (
                                <ItemRow
                                  key={item.uid}
                                  item={item}
                                  id={`ex-item-${s}-${p}-${k}`}
                                  index={k}
                                  last={k === part.items.length - 1}
                                  number={numbers.get(item.uid) ?? null}
                                  error={errors[`sections.${s}.parts.${p}.items.${k}.question_group_id`] ?? errors[`sections.${s}.parts.${p}.items.${k}`]}
                                  readOnly={readOnly}
                                  onMove={(dir) => move(part.items, k, dir, (items) => patchPart(s, p, { items }), t('exams.composer.item'))}
                                  onRemove={() => patchPart(s, p, { items: part.items.filter((_, i) => i !== k) })}
                                />
                              ))}
                            </ol>
                            {part.items.length === 0 && <p className="adm-note">{t('exams.composer.noItems')}</p>}
                            {!readOnly && (
                              <div>
                                <Button variant="secondary" size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} disabled={part.items.length >= LIMITS_COMPOSER.items} onClick={() => setPicker({ kind: 'group', s, p })}>
                                  {t('exams.composer.addItem')}
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {!readOnly && (
                    <div>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Plus size={16} aria-hidden="true" />}
                        disabled={section.parts.length >= LIMITS_COMPOSER.parts}
                        onClick={() => patchSection(s, { parts: [...section.parts, newPart(t('exams.composer.partDefault', { n: section.parts.length + 1 }))] })}
                      >
                        {t('exams.composer.addPart')}
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            </li>
          )
        })}
      </ol>
      {!readOnly && (
        <div>
          <Button leftIcon={<Plus size={16} aria-hidden="true" />} disabled={sections.length >= LIMITS_COMPOSER.sections} onClick={addSection}>
            {t('exams.composer.addSection')}
          </Button>
        </div>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>
      <PassagePickerDialog
        open={picker?.kind === 'passage'}
        skill={pickedSection?.skill}
        onClose={() => setPicker(null)}
        onPick={(passage: VersionPassageRef) => {
          if (picker) patchPart(picker.s, picker.p, { passage })
          setPicker(null)
        }}
      />
      <GroupPickerDialog
        open={picker?.kind === 'group'}
        skill={pickedSection?.skill}
        onClose={() => setPicker(null)}
        onPick={(group: VersionGroupRef) => {
          if (picker) {
            const part = sections[picker.s].parts[picker.p]
            patchPart(picker.s, picker.p, { items: [...part.items, { uid: newUid(), group }] })
          }
          setPicker(null)
        }}
      />
    </section>
  )
}

function PassageRow({
  passage,
  error,
  readOnly,
  onPick,
  onClear,
}: {
  passage: VersionPassageRef | null
  error?: string
  readOnly: boolean
  onPick: () => void
  onClear: () => void
}) {
  const { t } = useT()
  return (
    <div className="ex-pick">
      <p className="ex-pick__field">
        <span className="field__label">{t('exams.composer.passage')}</span>
        <br />
        {passage ? (
          <>
            <Link to={`/admin/question-bank/passages/${passage.id}`}>{passage.title}</Link>{' '}
            <Badge tone="info" variant="outline">{t('bank.revision', { n: passage.revision })}</Badge>
          </>
        ) : (
          t('exams.composer.noPassage')
        )}
        {error && <span className="field__error" role="alert">{error}</span>}
      </p>
      {!readOnly && (
        <>
          <Button variant="secondary" size="sm" onClick={onPick}>
            {passage ? t('bank.group.changePassage') : t('bank.group.choosePassage')}
          </Button>
          {passage && (
            <Button variant="ghost" size="sm" onClick={onClear}>
              {t('bank.group.removePassage')}
            </Button>
          )}
        </>
      )}
    </div>
  )
}

function ItemRow({
  item,
  id,
  index,
  last,
  number,
  error,
  readOnly,
  onMove,
  onRemove,
}: {
  item: ItemDraft
  id: string
  index: number
  last: boolean
  number: { start: number; end: number } | null
  error?: string
  readOnly: boolean
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
}) {
  const { t } = useT()
  const g = item.group
  return (
    <li id={id} tabIndex={-1} className="ex-item">
      <span className="ex-item__num">
        {number ? (number.start === number.end ? t('exams.composer.number', { n: number.start }) : t('exams.composer.numberRange', { from: number.start, to: number.end })) : t('exams.composer.unnumbered')}
      </span>
      <div className="ex-item__main">
        <Link to={`/admin/question-bank/groups/${g.id}`}>{g.title}</Link>
        <span className="adm-note">
          {t(QUESTION_TYPE_KEY[g.question_type])} - {t('bank.picker.questionsCount', { n: g.questions_count })}
        </span>
        <span className="ex-badges">
          <Badge tone="info" variant="outline">{t('bank.revision', { n: g.revision })}</Badge>
          <ContentStatusBadge status={g.status} />
        </span>
        {error && <span className="field__error" role="alert">{error}</span>}
      </div>
      {!readOnly && (
        <div className="adm-actions">
          <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.moveItemUp', { n: index + 1 })} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={18} aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.moveItemDown', { n: index + 1 })} disabled={last} onClick={() => onMove(1)}>
            <ArrowDown size={18} aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="sm" iconOnly aria-label={t('exams.composer.removeItem', { n: index + 1 })} onClick={onRemove}>
            <Trash2 size={18} aria-hidden="true" />
          </Button>
        </div>
      )}
    </li>
  )
}
