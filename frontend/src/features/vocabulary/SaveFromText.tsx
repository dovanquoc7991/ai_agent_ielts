import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { saveMyWord } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { TextField, Textarea } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { useVocabMutation } from './hooks'
import { contextSentence, saveFailure, selectedTerm } from './vocabLogic'
import './vocabulary.css'

/**
 * VOC-25: wraps the text of a finished attempt (the Listening transcript). Selecting a word or short phrase shows a
 * "Save to my words" button; it asks for the meaning, then saves with the attempt as its source.
 * Read-only for the exam: it only listens to the selection and calls POST /vocabulary/my-words.
 */
export function SaveFromText({ text, attemptId, source, children }: { text: string; attemptId: string; source: 'READING' | 'LISTENING'; children: ReactNode }) {
  const { t } = useT()
  const box = useRef<HTMLDivElement>(null)
  const [term, setTerm] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onChange = () => {
      const sel = document.getSelection()
      const root = box.current
      if (!sel || !root || sel.isCollapsed || !root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return
      // A selection that is too long keeps the earlier one out; an emptied selection leaves the button until dismissed
      // (tapping the button itself collapses the selection on some phones).
      setTerm(selectedTerm(sel.toString()))
    }
    document.addEventListener('selectionchange', onChange)
    return () => document.removeEventListener('selectionchange', onChange)
  }, [])

  return (
    <div ref={box} className="vocab-savetext">
      {children}
      <p className="visually-hidden">{t('vocabulary.fromExam.hint')}</p>
      {term && !open && (
        <div className="vocab-savetext__float" role="group" aria-label={t('vocabulary.fromExam.group')}>
          <Button size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} onPointerDown={(e) => e.preventDefault()} onClick={() => setOpen(true)}>
            {t('vocabulary.fromExam.save')}{' '}
            <span className="visually-hidden">({term})</span>
          </Button>
          <button type="button" className="vocab-savetext__close" aria-label={t('common.close')} onClick={() => setTerm(null)}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {open && term && (
        <SaveForm
          initial={term}
          context={contextSentence(text, term)}
          attemptId={attemptId}
          source={source}
          onClose={(saved) => {
            setOpen(false)
            if (saved) setTerm(null)
          }}
        />
      )}
    </div>
  )
}

function SaveForm({ initial, context, attemptId, source, onClose }: { initial: string; context: string | null; attemptId: string; source: 'READING' | 'LISTENING'; onClose: (saved: boolean) => void }) {
  const { t } = useT()
  const toast = useToast()
  const [term, setTerm] = useState(initial)
  const [meaning, setMeaning] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [failed, setFailed] = useState(false)
  const save = useVocabMutation(() =>
    saveMyWord({
      term: term.trim(),
      meaning: meaning.trim(),
      source,
      source_ref: { attempt_id: attemptId, ...(context ? { context_sentence: context } : {}) },
    }),
  )
  const termError = submitted && term.trim() === '' ? t('vocabulary.myWords.form.termRequired') : undefined
  const meaningError = submitted && meaning.trim() === '' ? t('vocabulary.myWords.form.meaningRequired') : undefined

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    if (term.trim() === '' || meaning.trim() === '') return
    save.mutate(undefined, {
      onSuccess: () => {
        toast.success(t('vocabulary.fromExam.saved', { word: term.trim() }))
        onClose(true)
      },
      onError: (error) => {
        if (saveFailure(error).kind === 'already_saved') {
          toast.info(t('vocabulary.fromExam.alreadySaved', { word: term.trim() }))
          onClose(true)
        } else setFailed(true)
      },
    })
  }

  return (
    <Modal
      open
      onClose={() => onClose(false)}
      title={t('vocabulary.fromExam.title')}
      size="md"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={() => onClose(false)} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-exam-word-form" loading={save.isPending}>
            {t('vocabulary.myWords.form.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-exam-word-form" className="vocab-form" onSubmit={submit} noValidate>
        {failed && <Alert tone="error">{t('vocabulary.myWords.form.failed')}</Alert>}
        <TextField label={t('vocabulary.myWords.form.term')} required maxLength={120} value={term} error={termError} onChange={(e) => setTerm(e.target.value)} />
        <Textarea label={t('vocabulary.myWords.form.meaning')} required rows={3} maxLength={1000} value={meaning} error={meaningError} onChange={(e) => setMeaning(e.target.value)} />
        {context && <p className="vocab-card__note" lang="en">{t('vocabulary.fromExam.context', { sentence: context })}</p>}
      </form>
    </Modal>
  )
}
