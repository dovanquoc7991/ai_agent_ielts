import { useState, type FormEvent } from 'react'
import { addDeckWord, createVocabDeck, updateVocabDeck, type VocabDeck } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { TextField, Textarea } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { DeckCoverField } from './DeckCoverField'
import { coverBody, NO_COVER_CHANGE, type CoverChoice } from './deckCoverLogic'
import { DeckWordPicker } from './DeckWordPicker'
import { saveFailure } from './vocabLogic'
import { useVocabMutation } from './hooks'

interface DeckFormProps {
  /** Edit this deck; without it the dialog creates a new personal deck. */
  deck?: VocabDeck
  open: boolean
  onClose: () => void
  onDone?: (deck: VocabDeck) => void
  /** Create mode: start the deck with this one word (public id of a bank or saved word) instead of the word picker. */
  withWord?: { ref: string; term: string }
  /** Return focus to the opener on close (default true); false when the opener is a menu that has closed. */
  restoreFocus?: boolean
}

/** Create (no `deck`) or edit a personal deck: name, description, cover and, when creating, the words to start with. */
export function DeckFormModal({ open, ...props }: DeckFormProps) {
  if (!open) return null
  return <DeckFormInner {...props} />
}

interface SaveResult {
  deck: VocabDeck
  failed: number
  total: number
}

function DeckFormInner({ deck, onClose, onDone, withWord, restoreFocus }: Omit<DeckFormProps, 'open'>) {
  const { t } = useT()
  const toast = useToast()
  const [title, setTitle] = useState(deck?.title ?? '')
  const [description, setDescription] = useState(deck?.description ?? '')
  const [cover, setCover] = useState<CoverChoice>(NO_COVER_CHANGE)
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useVocabMutation(async (body: { title: string; description: string }): Promise<SaveResult> => {
    const saved = deck
      ? await updateVocabDeck(deck.id, { ...body, ...coverBody(cover) })
      : await createVocabDeck({ ...(body.description ? body : { title: body.title }), ...coverBody(cover) })
    // The words go in one after another so a failure of one does not hide the others.
    const refs = withWord ? [withWord.ref] : Object.keys(picked)
    let missed = 0
    for (const [i, ref] of refs.entries()) {
      setProgress({ done: i, total: refs.length })
      try {
        await addDeckWord(saved.id, ref)
      } catch {
        missed += 1
      }
    }
    return { deck: saved, failed: missed, total: refs.length }
  })
  const titleError = submitted && !title.trim() ? t('vocabulary.decks.form.titleRequired') : server.title

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    setServer({})
    if (!title.trim()) return
    save.mutate(
      { title: title.trim(), description: description.trim() },
      {
        onSuccess: (r) => {
          if (deck) toast.success(t('vocabulary.decks.form.updated'))
          else if (withWord) {
            if (r.failed > 0) toast.warning(t('vocabulary.decks.add.createdWithout', { deck: r.deck.title, word: withWord.term }))
            else toast.success(t('vocabulary.decks.add.createdWith', { deck: r.deck.title, word: withWord.term }))
          } else if (r.failed > 0) toast.warning(t('vocabulary.decks.words.partial', { failed: r.failed, total: r.total }))
          else toast.success(t('vocabulary.decks.form.created'))
          onDone?.(r.deck)
          onClose()
        },
        onError: (error) => {
          setProgress(null)
          const f = saveFailure(error)
          if (f.kind === 'fields') setServer(f.errors)
          else setFailed(true)
        },
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(deck ? 'vocabulary.decks.form.renameTitle' : 'vocabulary.decks.form.createTitle')}
      size={deck || withWord ? 'sm' : 'md'}
      restoreFocus={restoreFocus}
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-deck-form" loading={save.isPending}>
            {t(deck ? 'vocabulary.decks.form.save' : 'vocabulary.decks.form.create')}
          </Button>
        </>
      }
    >
      <form id="vocab-deck-form" className="vocab-form" onSubmit={submit} noValidate>
        {failed && <Alert tone="error">{t('vocabulary.decks.form.failed')}</Alert>}
        <TextField label={t('vocabulary.decks.form.title')} required maxLength={120} value={title} error={titleError} onChange={(e) => setTitle(e.target.value)} />
        <Textarea label={t('vocabulary.decks.form.description')} rows={3} maxLength={500} value={description} error={server.description} onChange={(e) => setDescription(e.target.value)} />
        <DeckCoverField current={deck?.cover_url} value={cover} onChange={setCover} serverError={server.cover} />
        {!deck && !withWord && <DeckWordPicker selected={picked} onChange={setPicked} disabled={save.isPending} />}
        {progress && progress.total > 0 && (
          <p className="vocab-counts" role="status" aria-live="polite">
            {t('vocabulary.decks.words.progress', { done: progress.done, total: progress.total })}
          </p>
        )}
      </form>
    </Modal>
  )
}
