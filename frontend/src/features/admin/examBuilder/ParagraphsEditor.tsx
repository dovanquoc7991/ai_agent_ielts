import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Textarea } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { newUid } from '../../exams/uid'
import { moveItem } from '../reorder'
import type { Paragraph } from './builderLogic'

interface Props {
  idPrefix: string
  paragraphs: Paragraph[]
  onChange: (next: Paragraph[]) => void
  disabled?: boolean
  error?: string
}

/** One text box per paragraph of a passage: add, remove and reorder (move buttons, no drag needed). */
export function ParagraphsEditor({ idPrefix, paragraphs, onChange, disabled, error }: Props) {
  const { t } = useT()
  const [announce, setAnnounce] = useState('')
  const move = (i: number, to: number) => {
    onChange(moveItem(paragraphs, i, to))
    setAnnounce(t('examBuilder.paragraphs.moved', { n: i + 1, to: to + 1 }))
  }
  const update = (i: number, text: string) => onChange(paragraphs.map((p, k) => (k === i ? { ...p, text } : p)))
  const errorId = `${idPrefix}-error`
  return (
    <fieldset className="adm-fieldset" disabled={disabled} aria-describedby={error ? errorId : undefined}>
      <legend>{t('examBuilder.paragraphs.legend')}</legend>
      <p className="adm-note">{t('examBuilder.paragraphs.hint')}</p>
      {error && (
        <p className="field__error" id={errorId} role="alert">
          {error}
        </p>
      )}
      <ol className="ex-list">
        {paragraphs.map((p, i) => (
          <li key={p.uid}>
            <Card padding="md">
              <div className="stack">
                <Textarea
                  id={`${idPrefix}-${p.uid}`}
                  label={t('examBuilder.paragraphs.item', { n: i + 1 })}
                  rows={5}
                  value={p.text}
                  onChange={(e) => update(i, e.target.value)}
                />
                <div className="adm-actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={t('examBuilder.paragraphs.moveUp', { n: i + 1 })}
                    disabled={disabled || i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={18} aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={t('examBuilder.paragraphs.moveDown', { n: i + 1 })}
                    disabled={disabled || i === paragraphs.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={18} aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={t('examBuilder.paragraphs.remove', { n: i + 1 })}
                    disabled={disabled || paragraphs.length <= 1}
                    onClick={() => onChange(paragraphs.filter((_, k) => k !== i))}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ol>
      <div className="adm-actions">
        <Button variant="secondary" size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => onChange([...paragraphs, { uid: newUid(), text: '' }])}>
          {t('examBuilder.paragraphs.add')}
        </Button>
      </div>
      <p className="visually-hidden" role="status">
        {announce}
      </p>
    </fieldset>
  )
}
