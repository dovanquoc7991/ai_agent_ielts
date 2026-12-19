import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ADMIN_LEVELS, addAdminStationWords, createAdminVocabWord, updateAdminVocabWord, type AdminLevelName, type AdminWord, type AdminWordBody } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Select, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import { packReason, useErrorText } from './packShared'
import './adminVocab.css'

const MAX_EXAMPLES = 10
const REQUIRED = ['word', 'part_of_speech', 'vietnamese_meaning', 'english_definition'] as const

/**
 * Add a word to a level of an IELTS topic (`topicId`, `level`), or to a pack station (`stationId`, no level), or change one.
 * A station word that already exists in the bank is attached, which the toast says.
 */
export function WordModal({ topicId, stationId, level, word, onClose }: { topicId?: string; stationId?: string; level?: AdminLevelName; word: AdminWord | null; onClose: () => void }) {
  const { t } = useT()
  const errorText = useErrorText()
  const [v, setV] = useState({
    level: level ?? ('Basic' as AdminLevelName),
    word: word?.word ?? '',
    part_of_speech: word?.part_of_speech ?? '',
    ipa_uk: word?.ipa_uk ?? '',
    vietnamese_meaning: word?.vietnamese_meaning ?? '',
    english_definition: word?.english_definition ?? '',
  })
  const [examples, setExamples] = useState<string[]>(word?.examples.length ? word.examples : ['', '', ''])
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const save = useAdminMutation(
    async (body: AdminWordBody): Promise<{ attached: boolean }> => {
      const { level: lv, ...fields } = body
      if (word) {
        await updateAdminVocabWord(word.id, stationId ? fields : body)
        return { attached: false }
      }
      if (stationId) {
        const report = await addAdminStationWords(stationId, fields)
        return { attached: report.attached.length > 0 }
      }
      await createAdminVocabWord(topicId ?? '', { ...fields, level: lv })
      return { attached: false }
    },
    {
      success: (r) => t(word ? 'admin.vocabulary.form.saved' : r.attached ? 'admin.vocabulary.words.existingAttached' : 'admin.vocabulary.form.added'),
      onSuccess: onClose,
      onError: (error) => {
        const f = fieldErrors(error)
        setServer(f)
        // `word_in_pack` and the other pack refusals name the station and point to Move.
        const reason = packReason(error)
        setRefusal(reason ? errorText(error) : null)
        setFailed(Object.keys(f).length === 0 && !reason)
      },
    },
  )

  const filled = examples.map((e) => e.trim()).filter(Boolean)
  const missing = (k: (typeof REQUIRED)[number]) => !v[k].trim()
  const err = (k: string) => (submitted && REQUIRED.some((r) => r === k && missing(r)) ? t('admin.vocabulary.form.required') : server[k] || undefined)
  // The server counts only the sentences that were sent, so its message is shown for the group.
  const examplesError = submitted && filled.length === 0 ? t('admin.vocabulary.form.required') : Object.entries(server).find(([k, m]) => k.startsWith('examples') && m)?.[1]
  const set = (k: keyof typeof v, value: string) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value }))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    setRefusal(null)
    setServer({})
    if (REQUIRED.some(missing) || filled.length === 0) return
    save.mutate({
      level: v.level,
      word: v.word.trim(),
      part_of_speech: v.part_of_speech.trim(),
      ipa_uk: v.ipa_uk.trim() || null,
      vietnamese_meaning: v.vietnamese_meaning.trim(),
      english_definition: v.english_definition.trim(),
      examples: filled,
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(word ? 'admin.vocabulary.form.editTitle' : 'admin.vocabulary.form.addTitle')}
      size="lg"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-word-form" loading={save.isPending} disabled={save.throttle.locked}>
            {t('admin.vocabulary.form.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-word-form" className="av-form" onSubmit={submit} noValidate>
        <FormAlert message={failed ? t('admin.vocabulary.form.failed') : refusal} />
        {word && stationId && <p className="adm-note">{t('admin.vocabulary.words.editEverywhere')}</p>}
        <div className="adm-grid2">
          <TextField label={t('admin.vocabulary.form.word')} required maxLength={120} value={v.word} error={err('word')} onChange={(e) => set('word', e.target.value)} />
          {!stationId && <Select label={t('admin.vocabulary.form.level')} value={v.level} error={err('level')} options={ADMIN_LEVELS.map((l) => ({ value: l, label: t(`admin.vocabulary.level.${l}`) }))} onChange={(e) => set('level', e.target.value)} />}
          <TextField label={t('admin.vocabulary.form.pos')} required maxLength={24} hint={t('admin.vocabulary.form.posHint')} value={v.part_of_speech} error={err('part_of_speech')} onChange={(e) => set('part_of_speech', e.target.value)} />
          <TextField label={t('admin.vocabulary.form.ipa')} maxLength={80} value={v.ipa_uk} error={err('ipa_uk')} onChange={(e) => set('ipa_uk', e.target.value)} />
        </div>
        <TextField label={t('admin.vocabulary.form.meaning')} required maxLength={1000} value={v.vietnamese_meaning} error={err('vietnamese_meaning')} onChange={(e) => set('vietnamese_meaning', e.target.value)} />
        <TextField label={t('admin.vocabulary.form.definition')} required maxLength={1000} value={v.english_definition} error={err('english_definition')} onChange={(e) => set('english_definition', e.target.value)} />
        <fieldset className="av-examples" aria-describedby={examplesError ? 'av-examples-hint av-examples-error' : 'av-examples-hint'}>
          <legend>{t('admin.vocabulary.form.examples')}</legend>
          <p id="av-examples-hint" className="adm-note">{t('admin.vocabulary.form.examplesHint')}</p>
          {examplesError && (
            <p id="av-examples-error" className="field__error" role="alert">
              {examplesError}
            </p>
          )}
          {examples.map((text, i) => (
            <div className="av-examples__row" key={i}>
              <TextField label={t('admin.vocabulary.form.exampleN', { n: i + 1 })} maxLength={300} value={text} onChange={(e) => setExamples(examples.map((x, j) => (j === i ? e.target.value : x)))} />
              <Button variant="ghost" size="sm" iconOnly aria-label={t('admin.vocabulary.form.removeExample', { n: i + 1 })} disabled={examples.length === 1} onClick={() => setExamples(examples.filter((_, j) => j !== i))}>
                <Trash2 size={16} aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div>
            <Button variant="secondary" size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} disabled={examples.length >= MAX_EXAMPLES} onClick={() => setExamples([...examples, ''])}>
              {t('admin.vocabulary.form.addExample')}
            </Button>
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}
