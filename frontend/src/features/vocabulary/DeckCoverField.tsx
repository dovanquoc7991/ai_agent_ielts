import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { PracticeDeckCover } from '../practice/PracticeDeckCover'
import { validateCoverFile, type CoverChoice } from './deckCoverLogic'
import './deckCover.css'

/** File picker with preview for a deck cover (create and edit, learner and admin). */
export function DeckCoverField({
  current,
  value,
  onChange,
  serverError,
}: {
  /** The saved cover of the deck being edited. */
  current?: string | null
  value: CoverChoice
  onChange: (next: CoverChoice) => void
  serverError?: string
}) {
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const [problem, setProblem] = useState<'type' | 'size' | null>(null)
  // The preview URL is created in the pick handler and released when replaced, removed or unmounted.
  const [preview, setPreview] = useState<string | null>(null)
  const previewRef = useRef<string | null>(null)
  const setPreviewFor = (file: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = file ? URL.createObjectURL(file) : null
    setPreview(previewRef.current)
  }
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    },
    [],
  )

  const onPick = (file: File | undefined) => {
    if (input.current) input.current.value = '' // picking the same file again must fire a new change event
    if (!file) return
    const bad = validateCoverFile(file)
    setProblem(bad)
    if (bad) return
    setPreviewFor(file)
    onChange({ file, remove: false })
  }
  const shown = value.file ? preview : value.remove ? null : (current ?? null)
  const canRemove = value.file !== null || (!value.remove && Boolean(current))
  const error = problem ? t(`vocabulary.decks.cover.errors.${problem}`) : serverError
  return (
    <div className="deck-cover-field">
      <span className="deck-cover-field__label">{t('vocabulary.decks.cover.label')}</span>
      {shown && <PracticeDeckCover url={shown} className="deck-cover-field__preview" />}
      <p className="deck-cover-field__hint" id={hintId}>
        {t('vocabulary.decks.cover.hint')}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        className="visually-hidden"
        tabIndex={-1}
        aria-label={t('vocabulary.decks.cover.label')}
        aria-describedby={hintId}
        onChange={(e) => onPick(e.target.files?.[0])}
      />
      <div className="deck-cover-field__actions">
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}>
          {t(shown ? 'vocabulary.decks.cover.change' : 'vocabulary.decks.cover.choose')}
        </Button>
        {canRemove && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setProblem(null)
              setPreviewFor(null)
              onChange({ file: null, remove: Boolean(current) })
            }}
          >
            {t('vocabulary.decks.cover.remove')}
          </Button>
        )}
      </div>
      {value.file && <p className="deck-cover-field__hint">{value.file.name}</p>}
      {error && (
        <p className="deck-cover-field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
