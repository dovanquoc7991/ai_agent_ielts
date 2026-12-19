import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, EyeOff, Plus } from 'lucide-react'
import { useNavigate } from 'react-router'
import {
  VOCAB_ART_KEYS,
  createAdminVocabType,
  listAdminVocabTypes,
  updateAdminVocabType,
  type AdminVocabType,
  type VocabArtKey,
} from '../../../api'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn, type RowAction } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Modal, ConfirmDialog } from '../../../components/ui/Modal'
import { RadioGroup, Switch, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { SLUG_PATTERN, suggestSlug } from './TopicFormModal'
import { VocabAdminNav, packReason, useLocalName } from './packShared'
import '../../../pages/pages.css'
import './adminVocab.css'

/** The vocabulary types (IELTS, TOEIC, Conversation...): create, edit, hide and order. A type is never deleted. */
export default function AdminVocabTypesPage() {
  const { t } = useT()
  const nameOf = useLocalName()
  const navigate = useNavigate()
  const [editing, setEditing] = useState<AdminVocabType | 'new' | null>(null)
  const [hiding, setHiding] = useState<AdminVocabType | null>(null)
  const query = useQuery({ queryKey: adminKeys.list('vocab-types', {}), queryFn: ({ signal }) => listAdminVocabTypes(signal) })
  const rows = query.data ?? []

  const patch = useAdminMutation((v: { slug: string; body: Parameters<typeof updateAdminVocabType>[1] }) => updateAdminVocabType(v.slug, v.body), {
    onSuccess: () => setHiding(null),
    onError: () => setHiding(null),
  })
  const move = (row: AdminVocabType, dir: -1 | 1) => {
    const other = rows[rows.indexOf(row) + dir]
    if (!other) return
    // Swap the two positions; equal positions only move this row past the other.
    patch.mutate({ slug: row.id, body: { position: row.position === other.position ? other.position + dir : other.position } })
    if (row.position !== other.position) patch.mutate({ slug: other.id, body: { position: row.position } })
  }

  const columns: DataColumn<AdminVocabType>[] = [
    { key: 'name_en', header: t('admin.vocabulary.types.nameEn'), priority: 1, isPrimary: true, render: (x) => nameOf(x.name_en, x.name_vi) },
    { key: 'name_vi', header: t('admin.vocabulary.types.nameVi'), priority: 2 },
    { key: 'id', header: t('admin.vocabulary.types.slug'), priority: 3, render: (x) => <span className="adm-code">{x.id}</span> },
    { key: 'art', header: t('admin.vocabulary.types.art'), priority: 3, render: (x) => t(`admin.vocabulary.types.artNames.${x.art}`) },
    { key: 'packs_count', header: t('admin.vocabulary.types.packs'), priority: 1, align: 'end' },
    { key: 'words_count', header: t('admin.vocabulary.types.words'), priority: 2, align: 'end' },
    {
      key: 'visible',
      header: t('admin.vocabulary.types.visibility'),
      priority: 1,
      render: (x) => (
        <span className="av-vis">
          {x.visible ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
          {t(x.visible ? 'admin.vocabulary.types.visible' : 'admin.vocabulary.types.hidden')}
        </span>
      ),
    },
    { key: 'position', header: t('admin.vocabulary.types.order'), priority: 3, align: 'end' },
  ]
  const actions = (x: AdminVocabType): RowAction[] => {
    const i = rows.indexOf(x)
    return [
      { label: t('admin.vocabulary.types.openPacks'), onSelect: () => void navigate(`/admin/vocabulary/types/${x.id}/packs`) },
      { label: t('admin.vocabulary.types.edit'), onSelect: () => setEditing(x) },
      x.visible
        ? { label: t('admin.vocabulary.types.hide'), onSelect: () => setHiding(x) }
        : { label: t('admin.vocabulary.types.show'), onSelect: () => patch.mutate({ slug: x.id, body: { visible: true } }) },
      { label: t('admin.vocabulary.types.moveUp'), disabled: i <= 0, onSelect: () => move(x, -1) },
      { label: t('admin.vocabulary.types.moveDown'), disabled: i >= rows.length - 1, onSelect: () => move(x, 1) },
    ]
  }
  const add = (
    <Button leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setEditing('new')}>
      {t('admin.vocabulary.types.new')}
    </Button>
  )
  return (
    <div className="stack">
      <AdminSeo title={t('admin.vocabulary.types.title')} />
      <AdminPageHeader
        title={t('admin.vocabulary.types.title')}
        description={t('admin.vocabulary.types.description')}
        actions={add}
        breadcrumb={[{ label: t('admin.vocabulary.title'), to: '/admin/vocabulary' }, { label: t('admin.vocabulary.types.title') }]}
      />
      <VocabAdminNav />
      <DataTable
        caption={t('admin.vocabulary.types.caption')}
        columns={columns}
        rows={rows}
        rowKey={(x) => x.id}
        rowActions={actions}
        loading={query.isPending}
        error={query.isError}
        onRetry={() => void query.refetch()}
        emptyState={<EmptyState art="topics" title={t('admin.vocabulary.types.empty')} action={add} />}
      />
      {editing && <TypeFormModal type={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={hiding !== null}
        title={t('admin.vocabulary.types.hideTitle', { name: hiding ? nameOf(hiding.name_en, hiding.name_vi) : '' })}
        description={t('admin.vocabulary.types.hideConfirm')}
        confirmLabel={t('admin.vocabulary.types.hide')}
        destructive
        loading={patch.isPending}
        onCancel={() => setHiding(null)}
        onConfirm={() => hiding && patch.mutate({ slug: hiding.id, body: { visible: false } })}
      />
    </div>
  )
}

function TypeFormModal({ type, onClose }: { type: AdminVocabType | null; onClose: () => void }) {
  const { t } = useT()
  const [v, setV] = useState({
    name_en: type?.name_en ?? '',
    name_vi: type?.name_vi ?? '',
    slug: type?.id ?? '',
    lead_en: type?.lead_en ?? '',
    lead_vi: type?.lead_vi ?? '',
    art: (type?.art ?? 'generic') as VocabArtKey,
    visible: type?.visible ?? true,
  })
  const [slugTouched, setSlugTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const save = useAdminMutation(
    (body: Parameters<typeof createAdminVocabType>[0]) => (type ? updateAdminVocabType(type.id, body) : createAdminVocabType(body)),
    {
      success: t(type ? 'admin.vocabulary.types.saved' : 'admin.vocabulary.types.created'),
      onSuccess: onClose,
      onError: (error) => {
        const f = fieldErrors(error)
        if (packReason(error) === 'duplicate_group') f.slug = t('admin.vocabulary.errors.duplicate_group')
        setServer(f)
        setFailed(Object.keys(f).length === 0)
      },
    },
  )
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value, ...(k === 'name_en' && !type && !slugTouched ? { slug: suggestSlug(String(value)).slice(0, 40) } : {}) }))
  }
  const required = t('admin.vocabulary.form.required')
  const slug = v.slug.trim()
  const errors = {
    name_en: submitted && !v.name_en.trim() ? required : server.name_en,
    name_vi: submitted && !v.name_vi.trim() ? required : server.name_vi,
    slug: type ? undefined : submitted && !slug ? required : submitted && !SLUG_PATTERN.test(slug) ? t('admin.vocabulary.topicForm.slugInvalid') : server.slug,
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailed(false)
    setServer({})
    if (!v.name_en.trim() || !v.name_vi.trim() || (!type && (!slug || !SLUG_PATTERN.test(slug)))) return
    save.mutate({
      ...(type ? {} : { slug }),
      name_en: v.name_en.trim(),
      name_vi: v.name_vi.trim(),
      lead_en: v.lead_en.trim() || null,
      lead_vi: v.lead_vi.trim() || null,
      art: v.art,
      visible: v.visible,
    })
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={t(type ? 'admin.vocabulary.types.editTitle' : 'admin.vocabulary.types.new')}
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-type-form" loading={save.isPending} disabled={save.throttle.locked}>
            {t('admin.vocabulary.form.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-type-form" className="av-form" onSubmit={submit} noValidate>
        <FormAlert message={failed ? t('admin.vocabulary.types.failed') : null} />
        <TextField label={t('admin.vocabulary.types.nameEn')} required maxLength={100} value={v.name_en} error={errors.name_en} onChange={(e) => set('name_en', e.target.value)} />
        <TextField label={t('admin.vocabulary.types.nameVi')} required maxLength={100} value={v.name_vi} error={errors.name_vi} onChange={(e) => set('name_vi', e.target.value)} />
        <TextField
          label={t('admin.vocabulary.types.slug')}
          required={!type}
          maxLength={40}
          readOnly={type !== null}
          hint={t('admin.vocabulary.types.slugHelp')}
          value={v.slug}
          error={errors.slug}
          onChange={(e) => {
            setSlugTouched(true)
            set('slug', e.target.value)
          }}
        />
        <TextField label={t('admin.vocabulary.types.leadEn')} maxLength={160} hint={t('admin.vocabulary.types.leadCount', { n: v.lead_en.length })} value={v.lead_en} error={server.lead_en} onChange={(e) => set('lead_en', e.target.value)} />
        <TextField label={t('admin.vocabulary.types.leadVi')} maxLength={160} hint={t('admin.vocabulary.types.leadCount', { n: v.lead_vi.length })} value={v.lead_vi} error={server.lead_vi} onChange={(e) => set('lead_vi', e.target.value)} />
        <RadioGroup
          legend={t('admin.vocabulary.types.art')}
          name="vocab-type-art"
          variant="cards"
          value={v.art}
          options={VOCAB_ART_KEYS.map((k) => ({ value: k, label: t(`admin.vocabulary.types.artNames.${k}`) }))}
          onChange={(k) => set('art', k as VocabArtKey)}
        />
        <Switch label={t('admin.vocabulary.types.visibleSwitch')} checked={v.visible} onChange={(c) => set('visible', c)} />
      </form>
    </Modal>
  )
}
