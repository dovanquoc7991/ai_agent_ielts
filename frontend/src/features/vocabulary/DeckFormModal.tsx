import { useState, type FormEvent } from 'react'
import { createVocabDeck, updateVocabDeck, type VocabDeck } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { TextField, Textarea } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { saveFailure } from './vocabLogic'
import { useVocabMutation } from './hooks'

/** Create (no `deck`) or rename/describe a personal deck. */
export function DeckFormModal({ deck, open, onClose, onDone }: { deck?: VocabDeck; open: boolean; onClose: () => void; onDone?: (deck: VocabDeck) => void }) {
  if (!open) return null
  return <DeckFormInner deck={deck} onClose={onClose} onDone={onDone} />
}

function DeckFormInner({ deck, onClose, onDone }: { deck?: VocabDeck; onClose: () => void; onDone?: (deck: VocabDeck) => void }) {
  const { t } = useT()
  const toast = useToast()
  const [title, setTitle] = useState(deck?.title ?? '')
  const [description, setDescription] = useState(deck?.description ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useVocabMutation((body: { title: string; description: string }) =>
    deck ? updateVocabDeck(deck.id, body) : createVocabDeck(body.description ? body : { title: body.title }),
  )
  const titleError = submitted && !title.trim() ? t('vocabulary.decks.form.titleRequired') : server.title

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    if (!title.trim()) return
    save.mutate(
      { title: title.trim(), description: description.trim() },
      {
        onSuccess: (saved) => {
          toast.success(t(deck ? 'vocabulary.decks.form.updated' : 'vocabulary.decks.form.created'))
          onDone?.(saved)
          onClose()
        },
        onError: (error) => {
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
      size="sm"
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
      </form>
    </Modal>
  )
}
