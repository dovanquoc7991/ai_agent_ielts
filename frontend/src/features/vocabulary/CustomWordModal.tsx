import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { saveMyWord, updateMyWord, type UserWord } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { TextField, Textarea } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { useVocabMutation } from './hooks'
import { EMPTY_CUSTOM_WORD, customWordBody, saveFailure, validateCustomWord, type CustomWordValues } from './vocabLogic'

/** Add a custom word, or edit one (`word` set). A duplicate shows a link to the existing word. */
export function CustomWordModal({ word, open, onClose }: { word?: UserWord; open: boolean; onClose: () => void }) {
  if (!open) return null
  return <CustomWordForm word={word} onClose={onClose} />
}

function CustomWordForm({ word, onClose }: { word?: UserWord; onClose: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [v, setV] = useState<CustomWordValues>(
    word ? { term: word.term, pos: word.pos ?? '', meaning: word.meaning, example: word.example ?? '', note: word.note ?? '' } : EMPTY_CUSTOM_WORD,
  )
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [duplicate, setDuplicate] = useState<string | null | false>(false)
  const [failed, setFailed] = useState(false)

  const save = useVocabMutation((values: CustomWordValues) => {
    const body = customWordBody(values)
    // Editing sends every field; cleared optional fields go as null.
    return word
      ? updateMyWord(word.id, { term: body.term, meaning: body.meaning, pos: values.pos.trim() || null, example: values.example.trim() || null, note: values.note.trim() || null }).then(() => ({ restored: false }))
      : saveMyWord(body).then((r) => ({ restored: r.restored }))
  })

  const local = submitted ? validateCustomWord(v) : {}
  const err = (k: keyof CustomWordValues) => {
    const l = local[k]
    return l ? t(l.key, l.vars) : server[k]
  }
  const set = (k: keyof CustomWordValues, value: string) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setDuplicate(false)
    setV((cur) => ({ ...cur, [k]: value }))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    if (Object.keys(validateCustomWord(v)).length > 0) return
    save.mutate(v, {
      onSuccess: (r) => {
        if (r.restored) toast.info(t('vocabulary.myWords.form.restored'))
        else toast.success(t(word ? 'vocabulary.myWords.form.updated' : 'vocabulary.myWords.form.added'))
        onClose()
      },
      onError: (error) => {
        const f = saveFailure(error)
        if (f.kind === 'already_saved') setDuplicate(f.id)
        else if (f.kind === 'fields') setServer(f.errors)
        else setFailed(true)
      },
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(word ? 'vocabulary.myWords.form.editTitle' : 'vocabulary.myWords.form.addTitle')}
      size="md"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-word-form" loading={save.isPending}>
            {t('vocabulary.myWords.form.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-word-form" className="vocab-form" onSubmit={submit} noValidate>
        {duplicate !== false && (
          <Alert tone="warning">
            {t('vocabulary.myWords.form.duplicate')}{' '}
            <Link to={`/dashboard/vocabulary/my-words?q=${encodeURIComponent(v.term.trim())}${duplicate ? `&highlight=${duplicate}` : ''}`} onClick={onClose}>
              {t('vocabulary.myWords.form.duplicateLink')}
            </Link>
          </Alert>
        )}
        {failed && <Alert tone="error">{t('vocabulary.myWords.form.failed')}</Alert>}
        <div className="vocab-grid2">
          <TextField label={t('vocabulary.myWords.form.term')} required maxLength={120} value={v.term} error={err('term')} onChange={(e) => set('term', e.target.value)} />
          <TextField label={t('vocabulary.myWords.form.pos')} hint={t('vocabulary.myWords.form.posHint')} maxLength={24} value={v.pos} error={err('pos')} onChange={(e) => set('pos', e.target.value)} />
        </div>
        <Textarea label={t('vocabulary.myWords.form.meaning')} required rows={3} maxLength={1000} value={v.meaning} error={err('meaning')} onChange={(e) => set('meaning', e.target.value)} />
        <Textarea label={t('vocabulary.myWords.form.example')} rows={3} maxLength={300} value={v.example} error={err('example')} onChange={(e) => set('example', e.target.value)} />
        <Textarea label={t('vocabulary.myWords.form.note')} rows={3} maxLength={300} value={v.note} error={err('note')} onChange={(e) => set('note', e.target.value)} />
      </form>
    </Modal>
  )
}
