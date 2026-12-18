import { useState, type FormEvent } from 'react'
import { createAdminVocabTopic } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import './adminVocab.css'

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** "Education & Learning" -> "education-learning". */
export function suggestSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
}

/** Add a topic by hand: the slug follows the English name until the admin types one. */
export function TopicFormModal({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const [v, setV] = useState({ name: '', name_vi: '', slug: '' })
  const [slugTouched, setSlugTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useAdminMutation(createAdminVocabTopic, {
    success: t('admin.vocabulary.topicForm.added'),
    onSuccess: onClose,
    onError: (error) => {
      const f = fieldErrors(error)
      setServer(f)
      setFailed(Object.keys(f).length === 0)
    },
  })
  const set = (k: keyof typeof v, value: string) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value, ...(k === 'name' && !slugTouched ? { slug: suggestSlug(value) } : {}) }))
  }
  const name = v.name.trim()
  const nameVi = v.name_vi.trim()
  const slug = v.slug.trim()
  const required = t('admin.vocabulary.form.required')
  const errors = {
    name: submitted && !name ? required : server.name,
    name_vi: submitted && !nameVi ? required : server.name_vi,
    slug: submitted && !slug ? required : submitted && !SLUG_PATTERN.test(slug) ? t('admin.vocabulary.topicForm.slugInvalid') : server.slug,
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    setServer({})
    if (!name || !nameVi || !slug || !SLUG_PATTERN.test(slug)) return
    save.mutate({ slug, name, name_vi: nameVi })
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={t('admin.vocabulary.topicForm.title')}
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-topic-form" loading={save.isPending} disabled={save.throttle.locked}>
            {t('admin.vocabulary.form.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-topic-form" className="av-form" onSubmit={submit} noValidate>
        <FormAlert message={failed ? t('admin.vocabulary.topicForm.failed') : null} />
        <TextField label={t('admin.vocabulary.topicForm.name')} required maxLength={80} value={v.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
        <TextField label={t('admin.vocabulary.topicForm.nameVi')} required maxLength={80} value={v.name_vi} error={errors.name_vi} onChange={(e) => set('name_vi', e.target.value)} />
        <TextField
          label={t('admin.vocabulary.topicForm.slug')}
          required
          maxLength={60}
          hint={t('admin.vocabulary.topicForm.slugHint')}
          value={v.slug}
          error={errors.slug}
          onChange={(e) => {
            setSlugTouched(true)
            set('slug', e.target.value)
          }}
        />
      </form>
    </Modal>
  )
}
