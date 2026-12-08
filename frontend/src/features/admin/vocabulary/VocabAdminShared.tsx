import { useState } from 'react'
import { X } from 'lucide-react'
import { NavLink } from 'react-router'
import type { DeckStatus, WordStatus } from '../../../api'
import { Badge, type BadgeProps } from '../../../components/ui/Badge'
import { TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { addTags, MAX_TAGS } from './wordForm'
import '../../vocabulary/vocabulary.css'

/** Sub-navigation of the vocabulary admin area. */
export function VocabAdminNav() {
  const { t } = useT()
  const links: [string, MessageKey, boolean][] = [
    ['/admin/vocabulary', 'admin.vocabulary.nav.words', true],
    ['/admin/vocabulary/topics', 'admin.vocabulary.nav.topics', false],
    ['/admin/vocabulary/decks', 'admin.vocabulary.nav.decks', false],
    ['/admin/vocabulary/import', 'admin.vocabulary.nav.import', false],
  ]
  return (
    <nav aria-label={t('admin.vocabulary.nav.label')} className="vocab-nav">
      {links.map(([to, key, end]) => (
        <NavLink key={to} to={to} end={end} className="vocab-nav__link">
          {t(key)}
        </NavLink>
      ))}
    </nav>
  )
}

const TONE: Record<WordStatus | DeckStatus, BadgeProps['tone']> = {
  DRAFT: 'neutral',
  IN_REVIEW: 'warning',
  PUBLISHED: 'success',
  ARCHIVED: 'neutral',
}

/** Status as text (never colour alone). */
export function VocabStatusBadge({ status }: { status: WordStatus | DeckStatus }) {
  const { t } = useT()
  return (
    <Badge tone={TONE[status]} size="md">
      {t(`admin.vocabulary.status.${status}` as const)}
    </Badge>
  )
}

/** A list of short strings: type, then Enter or a comma to add; each chip has a remove button. */
export function TagListField({
  label,
  hint,
  value,
  onChange,
  error,
  id,
}: {
  label: string
  hint?: string
  value: string[]
  onChange: (next: string[]) => void
  error?: string
  id?: string
}) {
  const { t } = useT()
  const [text, setText] = useState('')
  const commit = () => {
    if (!text.trim()) return
    onChange(addTags(value, text))
    setText('')
  }
  return (
    <div className="vocab-tags">
      <TextField
        id={id}
        label={label}
        hint={hint ?? t('admin.vocabulary.editor.tagsHint')}
        error={error}
        value={text}
        disabled={value.length >= MAX_TAGS}
        autoComplete="off"
        onChange={(e) => {
          const v = e.target.value
          if (v.includes(',')) {
            onChange(addTags(value, v))
            setText('')
          } else setText(v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
        onBlur={commit}
      />
      {value.length > 0 && (
        <ul className="vocab-tags__list" aria-label={label}>
          {value.map((tag) => (
            <li key={tag} className="vocab-tags__chip">
              <span>{tag}</span>
              <button type="button" className="vocab-tags__remove" aria-label={t('admin.vocabulary.editor.removeTag', { tag })} onClick={() => onChange(value.filter((x) => x !== tag))}>
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
