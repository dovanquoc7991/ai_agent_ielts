import type { ReactNode } from 'react'
import type { ExamPreview, PreviewGroup, PreviewQuestion } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { AuthorizedMedia } from './AuthorizedMedia'
import { familyOf } from './families'
import { list, rec, str } from './json'
import { SKILL_KEY, TRUE_FALSE_VALUE_KEY } from './labels'
import { SafeHtml, TemplatePreview } from './SafeHtml'
import './exams.css'

type Preview = ExamPreview

interface Option {
  label: string
  text: string
}
const options = (v: unknown): Option[] => list(v).map((o) => ({ label: str(rec(o).label), text: str(rec(o).text) }))

function OptionList({ items, legend }: { items: Option[]; legend: string }) {
  if (items.length === 0) return null
  return (
    <ul className="ex-opts" aria-label={legend}>
      {items.map((o) => (
        <li key={o.label}>
          <strong>{o.label}</strong> {o.text}
        </li>
      ))}
    </ul>
  )
}

function QuestionView({
  q,
  group,
  number,
  showKeys,
}: {
  q: PreviewQuestion
  group: PreviewGroup
  number: number | null
  showKeys: boolean
}) {
  const { t } = useT()
  const p = rec(q.payload)
  const family = familyOf(group.question_type)
  const prompt = str(p.prompt) || str(p.statement)
  const bullets = list(p.bullets).map(str)
  return (
    <li className="ex-pq">
      <div className="ex-pq__head">
        {number !== null && <span className="ex-pq__num">{number}</span>}
        {q.slot_label && <Badge variant="outline">{q.slot_label}</Badge>}
        <span className="adm-note">{t('exams.preview.marks', { n: q.marks })}</span>
      </div>
      {prompt && <p className="adm-plain">{prompt}</p>}
      {family === 'trueFalse' && (
        <p className="adm-note">
          {(group.question_type === 'YES_NO_NOT_GIVEN' ? ['YES', 'NO', 'NOT_GIVEN'] : ['TRUE', 'FALSE', 'NOT_GIVEN']).map((v) => t(TRUE_FALSE_VALUE_KEY[v])).join(' / ')}
        </p>
      )}
      <OptionList items={options(p.options)} legend={t('bank.editor.options')} />
      {str(p.marker) && <p className="adm-note">{t('bank.editor.marker')}: {str(p.marker)}</p>}
      {bullets.length > 0 && (
        <ul className="ex-opts" aria-label={t('bank.editor.bullets')}>
          {bullets.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>
      )}
      {str(p.response_seconds) && <p className="adm-note">{t('exams.preview.responseSeconds', { n: str(p.response_seconds) })}</p>}
      {str(p.prep_seconds) && <p className="adm-note">{t('exams.preview.prepSeconds', { n: str(p.prep_seconds) })}</p>}
      {family === 'writing' && <p className="adm-note">{t('exams.preview.writingBox')}</p>}
      {showKeys && q.key && (
        <div className="ex-key">
          <strong>{t('exams.preview.key')}</strong>{' '}
          {q.key.answers.length > 0 ? q.key.answers.map((a) => a.value).join(' | ') : t('exams.preview.noKey')}
          {(q.key.explanation?.en || q.key.explanation?.vi) && (
            <p className="adm-note">
              {t('exams.preview.explanation')}: {q.key.explanation?.en || q.key.explanation?.vi}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

function GroupView({ group, start, showKeys }: { group: PreviewGroup; start: number | null; showKeys: boolean }) {
  const { t } = useT()
  const p = rec(group.payload)
  const family = familyOf(group.question_type)
  const template = str(p.template)
  return (
    <Card padding="md" as="article" aria-label={group.title} className="ex-pg">
      <h4>{group.title}</h4>
      {group.instruction && <p className="adm-plain">{group.instruction}</p>}
      {str(p.prompt) && <p className="adm-plain">{str(p.prompt)}</p>}
      {str(p.topic) && <p className="adm-note">{t('bank.editor.topic')}: {str(p.topic)}</p>}
      {str(p.max_words) && <p className="adm-note">{t('exams.preview.maxWords', { n: str(p.max_words) })}</p>}
      {str(p.min_words) && <p className="adm-note">{t('exams.preview.minWords', { n: str(p.min_words) })}</p>}
      {str(p.image_asset_id) && <AuthorizedMedia id={str(p.image_asset_id)} kind="IMAGE" alt={group.title} />}
      <OptionList items={options(p.options)} legend={t('bank.editor.options')} />
      <OptionList items={options(p.word_bank)} legend={t('bank.editor.wordBank')} />
      {template && <TemplatePreview template={template} />}
      {family === 'matching' && p.options_reusable === false && <p className="adm-note">{t('exams.preview.useOnce')}</p>}
      <ol className="ex-pqs">
        {group.questions.map((q, i) => (
          <QuestionView key={q.id} q={q} group={group} number={start === null ? null : start + i} showKeys={showKeys} />
        ))}
      </ol>
    </Card>
  )
}

function flatten(value: unknown, prefix = ''): [string, string][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return prefix ? [[prefix, String(value)]] : []
  return Object.entries(value).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k))
}

function Resolved({ title, config }: { title: string; config: unknown }) {
  const rows = flatten(config)
  if (rows.length === 0) return null
  return (
    <details className="ex-more">
      <summary>{title}</summary>
      <dl className="adm-dl">
        {rows.map(([k, v]) => (
          <div key={k} className="ex-resolved">
            <dt className="adm-code">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

/**
 * Read-only placeholder render of a composed exam (EX-04). It is NOT the Sprint 8 player: it shows the
 * student-safe payloads with question numbers, and answer keys only when `showKeys` is on.
 */
export function PreviewView({ preview, showKeys }: { preview: Preview; showKeys: boolean }): ReactNode {
  const { t } = useT()
  return (
    <div className="stack">
      <Resolved title={t('exams.preview.resolvedMode')} config={preview.config} />
      {preview.sections.map((section) => (
        <section key={section.position} className="stack" aria-label={section.title}>
          <h2 className="ex-h">
            {section.title} <Badge tone="info" variant="outline">{t(SKILL_KEY[section.skill])}</Badge>
          </h2>
          <Resolved title={t('exams.preview.resolvedSection')} config={section.config} />
          {section.parts.map((part) => (
            <Card key={part.position} padding="lg" as="section" aria-label={part.label}>
              <h3>{part.label}</h3>
              {part.instruction && <p className="adm-plain">{part.instruction}</p>}
              {part.passage && (
                <div className="ex-passage">
                  <h4>{part.passage.title}</h4>
                  {part.passage.audio && (
                    <AuthorizedMedia
                      id={part.passage.audio.id}
                      kind={part.passage.audio.kind}
                      alt={part.passage.audio.alt_text?.en || part.passage.title}
                    />
                  )}
                  {part.passage.body && <SafeHtml html={part.passage.body} />}
                  {showKeys && part.passage.transcript && (
                    <details className="ex-more">
                      <summary>{t('exams.preview.transcript')}</summary>
                      <p className="adm-plain">{part.passage.transcript}</p>
                    </details>
                  )}
                </div>
              )}
              {part.items.map((item) => (
                <GroupView key={item.position} group={item.group} start={item.number_start} showKeys={showKeys} />
              ))}
            </Card>
          ))}
        </section>
      ))}
    </div>
  )
}
