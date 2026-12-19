import { useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  addAdminVocabStation,
  distributeAdminVocabPack,
  isApiError,
  listAdminTopicOptions,
  updateAdminVocabStation,
  type AdminPackDetail,
  type AdminStation,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Skeleton } from '../../../components/ui/Skeleton'
import { Checkbox, RadioGroup, TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import { SLUG_PATTERN, suggestSlug } from './TopicFormModal'
import { errorCount, packReason, useErrorText, useLocalName } from './packShared'
import './adminVocab.css'

/** Add a station: pick a reusable topic (a removed one is restored), or create a topic and place it. */
export function AddTopicModal({ pack, onClose, onAdded }: { pack: AdminPackDetail; onClose: () => void; onAdded: (message: string) => void }) {
  const { t } = useT()
  const nameOf = useLocalName()
  const errorText = useErrorText()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState('')
  const [v, setV] = useState({ name: '', name_vi: '', slug: '' })
  const [slugTouched, setSlugTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const topics = useQuery({ queryKey: ['admin', 'vocab-topic-options', pack.id], queryFn: ({ signal }) => listAdminTopicOptions(pack.id, signal) })
  const add = useAdminMutation((topic: Parameters<typeof addAdminVocabStation>[1]) => addAdminVocabStation(pack.id, topic), {
    onSuccess: (station) => {
      onAdded(t('admin.vocabulary.station.added', { name: station.title || station.topic.name, n: station.position }))
      onClose()
    },
    onError: (e) => {
      const f = fieldErrors(e)
      if (packReason(e) === 'duplicate_topic') f.slug = t('admin.vocabulary.errors.duplicate_topic')
      setServer(f)
      setError(Object.keys(f).length === 0 ? errorText(e) : null)
    },
  })

  const q = search.trim().toLowerCase()
  const available = (topics.data ?? []).filter((x) => !x.in_pack && (!q || `${x.name} ${x.name_vi}`.toLowerCase().includes(q)))
  const chosen = available.find((x) => x.id === picked)
  const required = t('admin.vocabulary.form.required')
  const slug = v.slug.trim()
  const errors = {
    name: submitted && !v.name.trim() ? required : server.name,
    name_vi: submitted && !v.name_vi.trim() ? required : server.name_vi,
    slug: submitted && !slug ? required : submitted && !SLUG_PATTERN.test(slug) ? t('admin.vocabulary.topicForm.slugInvalid') : server.slug,
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setServer({})
    if (mode === 'existing') {
      if (picked) add.mutate(picked)
      return
    }
    setSubmitted(true)
    if (!v.name.trim() || !v.name_vi.trim() || !slug || !SLUG_PATTERN.test(slug)) return
    add.mutate({ slug, name: v.name.trim(), name_vi: v.name_vi.trim() })
  }
  const setField = (k: keyof typeof v, value: string) => {
    setServer((s) => ({ ...s, [k]: '' }))
    setV((cur) => ({ ...cur, [k]: value, ...(k === 'name' && !slugTouched ? { slug: suggestSlug(value) } : {}) }))
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={t('admin.vocabulary.station.addTopic')}
      dismissible={!add.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={add.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-add-topic" loading={add.isPending} disabled={(mode === 'existing' && !picked) || add.throttle.locked}>
            {t('admin.vocabulary.station.addTopic')}
          </Button>
        </>
      }
    >
      <form id="vocab-add-topic" className="av-form" onSubmit={submit} noValidate>
        <RadioGroup
          legend={t('admin.vocabulary.station.source')}
          name="vocab-topic-source"
          variant="pills"
          value={mode}
          options={[
            { value: 'existing', label: t('admin.vocabulary.station.existingTopic') },
            { value: 'new', label: t('admin.vocabulary.station.newTopic') },
          ]}
          onChange={(m) => setMode(m as 'existing' | 'new')}
        />
        <FormAlert message={error} />
        {mode === 'existing' ? (
          <>
            <TextField label={t('admin.vocabulary.station.searchTopics')} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
            {topics.isPending && <Skeleton variant="card" height={120} />}
            {topics.isError && <FormAlert message={t('admin.vocabulary.station.topicsFailed')} />}
            {topics.isSuccess && available.length === 0 && <p className="adm-note">{t('admin.vocabulary.station.noTopics')}</p>}
            {available.length > 0 && (
              <RadioGroup
                legend={t('admin.vocabulary.station.pickTopic')}
                name="vocab-topic-pick"
                value={picked}
                options={available.map((x) => ({
                  value: x.id,
                  label: `${nameOf(x.name, x.name_vi)}${x.removed_from_pack ? ` (${t('admin.vocabulary.station.restore')})` : ''} - ${t('admin.vocabulary.station.usedIn', { count: x.packs_count })}`,
                }))}
                onChange={setPicked}
              />
            )}
            {chosen?.removed_from_pack && <p className="adm-note">{t('admin.vocabulary.station.restoreHint')}</p>}
          </>
        ) : (
          <>
            <p className="adm-note">{t('admin.vocabulary.station.newTopicHelp')}</p>
            <TextField label={t('admin.vocabulary.topicForm.name')} required maxLength={80} value={v.name} error={errors.name} onChange={(e) => setField('name', e.target.value)} />
            <TextField label={t('admin.vocabulary.topicForm.nameVi')} required maxLength={80} value={v.name_vi} error={errors.name_vi} onChange={(e) => setField('name_vi', e.target.value)} />
            <TextField
              label={t('admin.vocabulary.topicForm.slug')}
              required
              maxLength={60}
              hint={t('admin.vocabulary.topicForm.slugHint')}
              value={v.slug}
              error={errors.slug}
              onChange={(e) => {
                setSlugTouched(true)
                setField('slug', e.target.value)
              }}
            />
          </>
        )}
      </form>
    </Modal>
  )
}

/** The name of a station in this pack only (empty = the topic's name). */
export function RenameStationModal({ station, onClose }: { station: AdminStation; onClose: () => void }) {
  const { t } = useT()
  const [title, setTitle] = useState(station.renamed ? (station.title ?? '') : '')
  const [titleVi, setTitleVi] = useState(station.renamed ? (station.title_vi ?? '') : '')
  const [failed, setFailed] = useState(false)
  const unchanged = title.trim() === (station.renamed ? (station.title ?? '') : '') && titleVi.trim() === (station.renamed ? (station.title_vi ?? '') : '')
  const save = useAdminMutation(
    () => updateAdminVocabStation(station.id, { title: title.trim() || null, title_vi: titleVi.trim() || null }),
    { success: t('admin.vocabulary.station.renamed'), onSuccess: onClose, onError: () => setFailed(true) },
  )
  return (
    <Modal
      open
      onClose={onClose}
      title={t('admin.vocabulary.station.renameTitle')}
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} disabled={unchanged || save.throttle.locked} onClick={() => save.mutate()}>
            {t('admin.vocabulary.form.save')}
          </Button>
        </>
      }
    >
      <div className="av-form">
        <FormAlert message={failed ? t('admin.vocabulary.station.renameFailed') : null} />
        <p className="adm-note">{t('admin.vocabulary.station.renameHelp')}</p>
        <TextField label={t('admin.vocabulary.station.nameEn')} maxLength={120} placeholder={station.topic.name} value={title} onChange={(e) => setTitle(e.target.value)} />
        <TextField label={t('admin.vocabulary.station.nameVi')} maxLength={120} placeholder={station.topic.name_vi} value={titleVi} onChange={(e) => setTitleVi(e.target.value)} />
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setTitle('')
              setTitleVi('')
            }}
          >
            {t('admin.vocabulary.station.useTopicName')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

const MOVED_SHOWN = 50

/** Re-split the words of the chosen stations evenly: a dry-run preview first, then Apply (with a confirmation when learners started). */
export function DistributeDialog({ pack, onClose, onDone }: { pack: AdminPackDetail; onClose: () => void; onDone: (message: string) => void }) {
  const { t } = useT()
  const errorText = useErrorText()
  const stationName = useStationName()
  const [selected, setSelected] = useState<string[]>(() => pack.stations.map((s) => s.id))
  const [debounced, setDebounced] = useState(selected)
  const [understood, setUnderstood] = useState(false)
  const [forceConfirm, setForceConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(selected), 300)
    return () => window.clearTimeout(id)
  }, [selected])

  const preview = useQuery({
    queryKey: ['vocab-distribute-preview', pack.id, debounced],
    queryFn: () => distributeAdminVocabPack(pack.id, { mode: 'rebalance', stations: debounced, dry_run: true }),
    enabled: debounced.length > 0,
    gcTime: 0,
    retry: false,
  })
  const data = preview.data
  const settled = debounced.join() === selected.join()
  const impact = pack.status === 'PUBLISHED' && pack.learners_started > 0
  const needConfirm = forceConfirm || (impact && (data?.confirm_required ?? (data?.moved_count ?? 0) > 0))
  const learners = data?.learners_started || pack.learners_started
  const words = pack.words_count
  const stationsCount = pack.stations.length
  const min = stationsCount ? Math.floor(words / stationsCount) : 0
  const max = stationsCount ? Math.ceil(words / stationsCount) : 0
  const avg = stationsCount ? words / stationsCount : 0

  const apply = useAdminMutation(
    () => distributeAdminVocabPack(pack.id, { mode: 'rebalance', stations: selected, ...(needConfirm ? { confirm: true } : {}) }),
    {
      onSuccess: (r) => {
        onDone(t('admin.vocabulary.distribute.done', { count: r.moved_count }))
        onClose()
      },
      onError: (e) => {
        if (packReason(e) === 'rebalance_confirm_required') setForceConfirm(true)
        setError(errorText(e))
      },
    },
  )
  const toggle = (id: string, on: boolean) => {
    setError(null)
    setSelected((cur) => (on ? pack.stations.map((s) => s.id).filter((x) => x === id || cur.includes(x)) : cur.filter((x) => x !== id)))
  }
  const titleOf = (id: string | null) => {
    const s = pack.stations.find((x) => x.id === id)
    return s ? stationName(s) : '-'
  }
  const nothing = data !== undefined && data.moved_count === 0
  const canApply = settled && data !== undefined && !nothing && selected.length > 0 && (!needConfirm || understood)

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={t('admin.vocabulary.distribute.title')}
      dismissible={!apply.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={apply.isPending}>
            {t('common.cancel')}
          </Button>
          <Button loading={apply.isPending} disabled={!canApply || apply.throttle.locked} onClick={() => apply.mutate()}>
            {t('admin.vocabulary.distribute.apply')}
          </Button>
        </>
      }
    >
      <div className="av-form">
        <p>{t('admin.vocabulary.distribute.intro', { words, stations: stationsCount, min, max })}</p>
        {(avg > 30 || avg < 5) && <p className="adm-note">{t('admin.vocabulary.distribute.hint')}</p>}
        <FormAlert message={error} />
        <fieldset className="av-examples">
          <legend>{t('admin.vocabulary.distribute.stations')}</legend>
          {pack.stations.map((s) => (
            <Checkbox
              key={s.id}
              label={`${stationName(s)} (${s.words_count})`}
              checked={selected.includes(s.id)}
              onChange={(e) => toggle(s.id, e.target.checked)}
            />
          ))}
        </fieldset>
        <div aria-live="polite" aria-busy={preview.isFetching}>
          {(preview.isFetching || !settled) && selected.length > 0 && <Skeleton variant="card" height={96} />}
          {preview.isError && <FormAlert message={isApiError(preview.error) ? errorText(preview.error) : t('admin.vocabulary.errors.unknown')} />}
          {!preview.isFetching && settled && data && (
            <>
              <table className="av-table">
                <caption className="visually-hidden">{t('admin.vocabulary.distribute.preview')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('admin.vocabulary.distribute.station')}</th>
                    <th scope="col">{t('admin.vocabulary.distribute.now')}</th>
                    <th scope="col">{t('admin.vocabulary.distribute.after')}</th>
                    <th scope="col">{t('admin.vocabulary.distribute.change')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.stations.map((s) => (
                    <tr key={s.id}>
                      <th scope="row">{s.title}</th>
                      <td>{s.before}</td>
                      <td>{s.after}</td>
                      <td>{s.change > 0 ? `+${s.change}` : s.change}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="adm-note">{t('admin.vocabulary.distribute.caption')}</p>
              {nothing ? (
                <p>{t('admin.vocabulary.distribute.even')}</p>
              ) : (
                <>
                  <p>{t('admin.vocabulary.distribute.moves', { count: data.moved_count })}</p>
                  <details>
                    <summary>{t('admin.vocabulary.distribute.movedList')}</summary>
                    <ul className="av-list">
                      {data.moved.slice(0, MOVED_SHOWN).map((m) => (
                        <li key={m.id}>{t('admin.vocabulary.distribute.movedRow', { word: m.word, from: titleOf(m.from_station), to: titleOf(m.to_station) })}</li>
                      ))}
                    </ul>
                    {data.moved.length > MOVED_SHOWN && <p className="adm-note">{t('admin.vocabulary.distribute.andMore', { count: data.moved.length - MOVED_SHOWN })}</p>}
                  </details>
                </>
              )}
            </>
          )}
        </div>
        {needConfirm && !nothing && (
          <Alert tone="warning">
            <p>{t('admin.vocabulary.pack.impact', { count: errorCount(apply.error, 'learners_started') || learners })}</p>
            <Checkbox label={t('admin.vocabulary.distribute.confirm', { count: errorCount(apply.error, 'learners_started') || learners })} checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          </Alert>
        )}
      </div>
    </Modal>
  )
}

/** The name of a station in the UI language (its pack-level title, else the topic's name). */
export function useStationName() {
  const nameOf = useLocalName()
  return (s: Pick<AdminStation, 'title' | 'title_vi' | 'topic'>) => nameOf(s.title, s.title_vi) || nameOf(s.topic.name, s.topic.name_vi)
}
