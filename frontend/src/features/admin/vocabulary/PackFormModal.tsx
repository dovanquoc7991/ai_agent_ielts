import { useState, type FormEvent } from 'react'
import { VOCAB_ART_KEYS, createAdminVocabPack, updateAdminVocabPack, type AdminPack, type AdminPackBody, type VocabArtKey } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { RadioGroup, Select, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import { SLUG_PATTERN, suggestSlug } from './TopicFormModal'
import { difficultyKey, packReason } from './packShared'
import './adminVocab.css'

/** Create a pack (a DRAFT) in a type, or change the details of one. `onSaved` receives the stored pack. */
export function PackFormModal({ typeSlug, pack, onClose, onSaved }: { typeSlug: string; pack: AdminPack | null; onClose: () => void; onSaved?: (pack: AdminPack) => void }) {
  const { t } = useT()
  const [v, setV] = useState({
    name_en: pack?.name_en ?? '',
    name_vi: pack?.name_vi ?? '',
    slug: pack?.slug ?? '',
    difficulty: String(pack?.difficulty ?? 1),
    range_label: pack?.range_label ?? '',
    target_words: pack?.target_words === null || pack?.target_words === undefined ? '' : String(pack.target_words),
    description_en: pack?.description_en ?? '',
    description_vi: pack?.description_vi ?? '',
    art: pack?.art ?? '',
  })
  const [slugTouched, setSlugTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useAdminMutation(
    (body: AdminPackBody) => (pack ? updateAdminVocabPack(pack.id, body) : createAdminVocabPack(typeSlug, body)),
    {
      success: t(pack ? 'admin.vocabulary.packs.saved' : 'admin.vocabulary.packs.created'),
      onSuccess: (saved) => {
        onClose()
        onSaved?.(saved)
      },
      onError: (error) => {
        const f = fieldErrors(error)
        if (packReason(error) === 'duplicate_pack') f.slug = t('admin.vocabulary.errors.duplicate_pack')
        setServer(f)
        setFailed(Object.keys(f).length === 0)
      },
    },
  )
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value, ...(k === 'name_en' && !pack && !slugTouched ? { slug: suggestSlug(String(value)) } : {}) }))
  }
  const required = t('admin.vocabulary.form.required')
  const slug = v.slug.trim()
  const target = v.target_words.trim()
  const targetOk = target === '' || (Number.isInteger(Number(target)) && Number(target) >= 0)
  const errors = {
    name_en: submitted && !v.name_en.trim() ? required : server.name_en,
    name_vi: submitted && !v.name_vi.trim() ? required : server.name_vi,
    slug: pack ? undefined : submitted && !slug ? required : submitted && !SLUG_PATTERN.test(slug) ? t('admin.vocabulary.topicForm.slugInvalid') : server.slug,
    target_words: submitted && !targetOk ? t('admin.vocabulary.packs.targetInvalid') : server.target_words,
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    setServer({})
    if (!v.name_en.trim() || !v.name_vi.trim() || !targetOk || (!pack && (!slug || !SLUG_PATTERN.test(slug)))) return
    save.mutate({
      ...(pack ? {} : { slug }),
      name_en: v.name_en.trim(),
      name_vi: v.name_vi.trim(),
      difficulty: Number(v.difficulty),
      range_label: v.range_label.trim() || null,
      target_words: target === '' ? null : Number(target),
      description_en: v.description_en.trim() || null,
      description_vi: v.description_vi.trim() || null,
      art: (v.art || null) as VocabArtKey | null,
    })
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={t(pack ? 'admin.vocabulary.packs.editTitle' : 'admin.vocabulary.packs.new')}
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-pack-form" loading={save.isPending} disabled={save.throttle.locked}>
            {t('admin.vocabulary.form.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-pack-form" className="av-form" onSubmit={submit} noValidate>
        <FormAlert message={failed ? t('admin.vocabulary.packs.failed') : null} />
        <div className="adm-grid2">
          <TextField label={t('admin.vocabulary.packs.nameEn')} required maxLength={100} value={v.name_en} error={errors.name_en} onChange={(e) => set('name_en', e.target.value)} />
          <TextField label={t('admin.vocabulary.packs.nameVi')} required maxLength={100} value={v.name_vi} error={errors.name_vi} onChange={(e) => set('name_vi', e.target.value)} />
          <TextField
            label={t('admin.vocabulary.types.slug')}
            required={!pack}
            maxLength={60}
            readOnly={pack !== null}
            hint={t('admin.vocabulary.types.slugHelp')}
            value={v.slug}
            error={errors.slug}
            onChange={(e) => {
              setSlugTouched(true)
              set('slug', e.target.value)
            }}
          />
          <Select
            label={t('admin.vocabulary.packs.difficultyLabel')}
            value={v.difficulty}
            error={server.difficulty}
            options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: t(difficultyKey(n)) }))}
            onChange={(e) => set('difficulty', e.target.value)}
          />
          <TextField label={t('admin.vocabulary.packs.rangeLabel')} maxLength={40} value={v.range_label} error={server.range_label} onChange={(e) => set('range_label', e.target.value)} />
          <TextField label={t('admin.vocabulary.packs.target')} type="number" min={0} value={v.target_words} error={errors.target_words} onChange={(e) => set('target_words', e.target.value)} />
        </div>
        <TextField label={t('admin.vocabulary.packs.descriptionEn')} maxLength={255} value={v.description_en} error={server.description_en} onChange={(e) => set('description_en', e.target.value)} />
        <TextField label={t('admin.vocabulary.packs.descriptionVi')} maxLength={255} value={v.description_vi} error={server.description_vi} onChange={(e) => set('description_vi', e.target.value)} />
        <RadioGroup
          legend={t('admin.vocabulary.types.art')}
          name="vocab-pack-art"
          variant="cards"
          value={v.art}
          options={[{ value: '', label: t('admin.vocabulary.packs.artSame') }, ...VOCAB_ART_KEYS.map((k) => ({ value: k, label: t(`admin.vocabulary.types.artNames.${k}`) }))]}
          onChange={(k) => set('art', k as VocabArtKey | '')}
        />
      </form>
    </Modal>
  )
}
