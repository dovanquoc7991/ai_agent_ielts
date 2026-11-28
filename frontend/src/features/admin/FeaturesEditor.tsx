import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Checkbox, TextField } from '../../components/ui/fields'
import { moveItem } from './reorder'
import { newUid, type FeatureDraft } from './packageForm'

interface Props {
  value: FeatureDraft[]
  onChange: (next: FeatureDraft[]) => void
  max?: number
  maxLength?: number
  error?: string
}

/** Feature list with keyboard reordering (Up/Down buttons), live announcements and add/remove. */
export function FeaturesEditor({ value, onChange, max = 30, maxLength = 120, error }: Props) {
  const [announce, setAnnounce] = useState('')
  const focusNext = useRef<{ uid: string; kind: 'up' | 'down' | 'label' } | null>(null)

  useEffect(() => {
    const target = focusNext.current
    if (!target) return
    focusNext.current = null
    document.getElementById(`feat-${target.uid}-${target.kind}`)?.focus()
  })

  const update = (uid: string, patch: Partial<FeatureDraft>) =>
    onChange(value.map((f) => (f.uid === uid ? { ...f, ...patch } : f)))

  const move = (index: number, dir: -1 | 1) => {
    const to = index + dir
    const uid = value[index].uid
    onChange(moveItem(value, index, to))
    const atEnd = to === 0 || to === value.length - 1
    focusNext.current = { uid, kind: atEnd ? (dir === -1 ? 'down' : 'up') : dir === -1 ? 'up' : 'down' }
    setAnnounce(`Feature moved to position ${to + 1} of ${value.length}`)
  }

  const add = (afterIndex = value.length - 1) => {
    if (value.length >= max) return
    const item: FeatureDraft = { uid: newUid(), label: '', feature_key: null, is_highlight: false }
    const next = value.slice()
    next.splice(afterIndex + 1, 0, item)
    onChange(next)
    focusNext.current = { uid: item.uid, kind: 'label' }
  }

  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index))
    setAnnounce(`Feature ${index + 1} removed`)
  }

  return (
    <div>
      {value.length === 0 && <p className="adm-note">No features yet. Add the benefits customers get.</p>}
      <ol className="adm-feat" aria-label="Features">
        {value.map((f, i) => (
          <li key={f.uid}>
            <TextField
              id={`feat-${f.uid}-label`}
              fieldClassName="adm-feat__field"
              label={`Feature ${i + 1}`}
              value={f.label}
              maxLength={maxLength}
              onChange={(e) => update(f.uid, { label: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  add(i)
                }
              }}
            />
            <Checkbox
              label="Highlight"
              checked={f.is_highlight}
              onChange={(e) => update(f.uid, { is_highlight: e.target.checked })}
            />
            <Button
              id={`feat-${f.uid}-up`}
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={`Move feature ${i + 1} up`}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUp size={18} aria-hidden="true" />
            </Button>
            <Button
              id={`feat-${f.uid}-down`}
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={`Move feature ${i + 1} down`}
              disabled={i === value.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown size={18} aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="sm" iconOnly aria-label={`Remove feature ${i + 1}`} onClick={() => remove(i)}>
              <Trash2 size={18} aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="adm-actions">
        <Button variant="secondary" size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} disabled={value.length >= max} onClick={() => add()}>
          Add feature
        </Button>
        {value.length >= max && <span className="adm-note">Maximum of {max} features.</span>}
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <span className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </span>
    </div>
  )
}
