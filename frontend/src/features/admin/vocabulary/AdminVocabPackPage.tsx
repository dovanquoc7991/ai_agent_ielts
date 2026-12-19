import { useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ChevronDown, ChevronRight, CircleAlert, GripVertical, Info, MoreVertical, Plus, Shuffle } from 'lucide-react'
import { Link, useParams } from 'react-router'
import {
  archiveAdminVocabPack,
  getAdminVocabPack,
  isApiError,
  orderAdminVocabStations,
  removeAdminVocabStation,
  updateAdminVocabPack,
  type AdminPackDetail,
  type AdminStation,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Menu, MenuItem } from '../../../components/ui/Menu'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { moveItem } from '../reorder'
import { useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { AddTopicModal, DistributeDialog, RenameStationModal, useStationName } from './PackDialogs'
import { PackFormModal } from './PackFormModal'
import { Difficulty, PackStatusBadge, errorCount, packReason, useErrorText, useLocalName } from './packShared'
import '../../../pages/pages.css'
import './adminVocab.css'

/** Words a station needs before it is not flagged as small (the learner session is 10; the spec warns under 5). */
const FEW_WORDS = 5
const PREVIEW_WORDS = 5

type Dialog = 'add' | 'distribute' | 'edit' | 'publish' | 'unpublish' | 'archive' | null

/** One pack: summary, publish checklist, and its stations (sortable by keyboard and menu). */
export default function AdminVocabPackPage() {
  const { packId = '' } = useParams()
  const { t } = useT()
  const nameOf = useLocalName()
  const stationName = useStationName()
  const errorText = useErrorText()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [renaming, setRenaming] = useState<AdminStation | null>(null)
  const [removing, setRemoving] = useState<AdminStation | null>(null)
  const [forceConfirm, setForceConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [orderError, setOrderError] = useState(false)
  const [live, setLive] = useState('')
  const [local, setLocal] = useState<string[] | null>(null)
  const [held, setHeld] = useState<{ id: string; before: string[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const query = useQuery({ queryKey: adminKeys.detail('vocab-packs', packId), queryFn: ({ signal }) => getAdminVocabPack(packId, signal) })

  const status = useAdminMutation(
    (v: { status: 'DRAFT' | 'PUBLISHED' }) => updateAdminVocabPack(packId, v),
    {
      success: (_d, v) => t(v.status === 'PUBLISHED' ? 'admin.vocabulary.pack.published' : 'admin.vocabulary.pack.unpublished'),
      onSuccess: () => setDialog(null),
      onError: (e) => {
        setDialog(null)
        setError(errorText(e))
      },
    },
  )
  const archive = useAdminMutation(() => archiveAdminVocabPack(packId), {
    success: t('admin.vocabulary.packs.archived'),
    onSuccess: () => setDialog(null),
    onError: (e) => {
      setDialog(null)
      setError(errorText(e))
    },
  })
  const order = useAdminMutation((ids: string[]) => orderAdminVocabStations(packId, ids), {
    onSuccess: () => setLocal(null),
    onError: () => {
      setLocal(null)
      setOrderError(true)
    },
  })
  const remove = useAdminMutation((s: AdminStation) => removeAdminVocabStation(s.id, s.learners_started > 0 || forceConfirm), {
    success: t('admin.vocabulary.station.removed'),
    onSuccess: () => setRemoving(null),
    onError: (e) => {
      if (packReason(e) === 'station_confirm_required') {
        setForceConfirm(true)
        setError(errorText(e))
      } else {
        setRemoving(null)
        setError(errorText(e))
      }
    },
  })

  if (query.isPending) return <Skeleton variant="card" height={320} />
  if (query.isError) {
    const notFound = isApiError(query.error) && query.error.status === 404
    return (
      <ErrorState
        variant={notFound ? '404' : 'inline'}
        title={notFound ? t('admin.vocabulary.pack.notFound') : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={t('common.tryAgain')}
        actions={<Link to="/admin/vocabulary/types">{t('admin.vocabulary.packs.backToTypes')}</Link>}
      />
    )
  }

  const pack: AdminPackDetail = query.data
  const name = nameOf(pack.name_en, pack.name_vi)
  const byId = new Map(pack.stations.map((s) => [s.id, s]))
  const stations = local ? local.map((id) => byId.get(id)).filter((s): s is AdminPackDetail['stations'][number] => s !== undefined) : pack.stations
  const ids = stations.map((s) => s.id)
  const published = pack.status === 'PUBLISHED'
  const impact = published && pack.learners_started > 0
  const c = pack.checks
  const noStations = pack.stations.length === 0
  const noWords = pack.words_count === 0
  const warnings = [
    c.stations_under_min > 0 ? t('admin.vocabulary.pack.rule.small', { count: c.stations_under_min, min: FEW_WORDS }) : null,
    c.below_target && pack.target_words !== null ? t('admin.vocabulary.pack.rule.target', { words: pack.words_count, target: pack.target_words }) : null,
  ].filter((w): w is string => w !== null)
  const blockReason = !c.can_publish ? t('admin.vocabulary.pack.rule.blocking', { count: c.min_station_words }) : null

  const save = (next: string[]) => {
    setOrderError(false)
    setLocal(next)
    order.mutate(next)
  }
  const moveBy = (s: AdminStation, dir: -1 | 1) => {
    const i = ids.indexOf(s.id)
    const next = moveItem(ids, i, i + dir)
    save(next)
    setLive(t('admin.vocabulary.station.moved', { name: stationName(s), n: i + dir + 1, total: ids.length }))
  }
  const onGripKey = (s: AdminStation, e: KeyboardEvent) => {
    const total = ids.length
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!held) {
        setHeld({ id: s.id, before: ids })
        setLive(t('admin.vocabulary.station.pickedUp', { name: stationName(s), n: ids.indexOf(s.id) + 1, total }))
      } else {
        setHeld(null)
        setLive(t('admin.vocabulary.station.dropped', { name: stationName(s), n: ids.indexOf(s.id) + 1, total }))
        if (ids.join() !== held.before.join()) save(ids)
      }
    } else if (held && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const i = ids.indexOf(s.id)
      const to = Math.max(0, Math.min(total - 1, i + (e.key === 'ArrowUp' ? -1 : 1)))
      setLocal(moveItem(ids, i, to))
      setLive(t('admin.vocabulary.station.moved', { name: stationName(s), n: to + 1, total }))
    } else if (held && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setLocal(held.before.join() === pack.stations.map((x) => x.id).join() ? null : held.before)
      setHeld(null)
      setLive(t('admin.vocabulary.station.cancelled'))
    }
  }
  const publish = () => {
    setError(null)
    if (warnings.length > 0) setDialog('publish')
    else status.mutate({ status: 'PUBLISHED' })
  }
  const headerActions = (
    <>
      <Button
        variant="secondary"
        leftIcon={<Shuffle size={16} aria-hidden="true" />}
        disabled={noStations || noWords}
        aria-describedby={noStations || noWords ? 'pack-distribute-help' : undefined}
        onClick={() => setDialog('distribute')}
      >
        {t('admin.vocabulary.distribute.title')}
      </Button>
      {pack.status === 'DRAFT' && (
        <Button disabled={!c.can_publish} loading={status.isPending} onClick={publish}>
          {t('admin.vocabulary.pack.publish')}
        </Button>
      )}
      {published && (
        <Button variant="secondary" onClick={() => setDialog('unpublish')}>
          {t('admin.vocabulary.pack.unpublish')}
        </Button>
      )}
      {pack.status === 'ARCHIVED' && (
        <Button loading={status.isPending} onClick={() => status.mutate({ status: 'DRAFT' })}>
          {t('admin.vocabulary.packs.restore')}
        </Button>
      )}
      <Button leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setDialog('add')}>
        {t('admin.vocabulary.station.addTopic')}
      </Button>
      <Menu
        placement="bottom-end"
        trigger={
          <Button variant="ghost" iconOnly aria-label={t('admin.vocabulary.pack.moreActions')}>
            <MoreVertical size={18} aria-hidden="true" />
          </Button>
        }
      >
        <MenuItem onSelect={() => setDialog('edit')}>{t('admin.vocabulary.packs.edit')}</MenuItem>
        <MenuItem destructive disabled={pack.status === 'ARCHIVED'} onSelect={() => setDialog('archive')}>
          {t('admin.vocabulary.packs.archive')}
        </MenuItem>
      </Menu>
    </>
  )

  return (
    <div className="stack">
      <AdminSeo title={name} />
      <AdminPageHeader
        title={name}
        actions={headerActions}
        breadcrumb={[
          { label: t('admin.vocabulary.title'), to: '/admin/vocabulary' },
          { label: t('admin.vocabulary.types.title'), to: '/admin/vocabulary/types' },
          { label: pack.type, to: `/admin/vocabulary/types/${pack.type}/packs` },
          { label: name },
        ]}
      />
      <div className="adm-actions">
        <PackStatusBadge status={pack.status} />
        {pack.status === 'DRAFT' && blockReason && <span className="adm-note">{blockReason}</span>}
        {(noStations || noWords) && (
          <span id="pack-distribute-help" className="adm-note">
            {t(noStations ? 'admin.vocabulary.distribute.addTopicFirst' : 'admin.vocabulary.distribute.addWordsFirst')}
          </span>
        )}
      </div>
      <FormAlert message={error} />
      <FormAlert message={orderError ? t('admin.vocabulary.station.orderFailed') : null} />

      <dl className="adm-dl av-summary">
        <dt>{t('admin.vocabulary.packs.stations')}</dt>
        <dd>{pack.stations_count}</dd>
        <dt>{t('admin.vocabulary.packs.words')}</dt>
        <dd>{pack.words_count}</dd>
        <dt>{t('admin.vocabulary.packs.target')}</dt>
        <dd>{pack.target_words ?? '-'}</dd>
        <dt>{t('admin.vocabulary.packs.difficultyLabel')}</dt>
        <dd>
          <Difficulty value={pack.difficulty} />
        </dd>
        <dt>{t('admin.vocabulary.packs.rangeLabel')}</dt>
        <dd>{pack.range_label ?? '-'}</dd>
        <dt>{t('admin.vocabulary.packs.learners')}</dt>
        <dd>{pack.status === 'DRAFT' ? '-' : pack.learners_started}</dd>
      </dl>

      {impact && (
        <Alert tone="warning" role="status">
          {t('admin.vocabulary.pack.impact', { count: pack.learners_started })}
        </Alert>
      )}

      {pack.status === 'DRAFT' && (
        <Card as="section" aria-labelledby="pack-checklist">
          <h2 id="pack-checklist" className="av-h2">
            {t('admin.vocabulary.pack.checklist')}
          </h2>
          <ul className="av-checks">
            {!c.can_publish && (
              <li>
                <CircleAlert size={16} aria-hidden="true" /> <span className="visually-hidden">{t('admin.vocabulary.pack.blockingLabel')}: </span>
                {t('admin.vocabulary.pack.rule.blocking', { count: c.min_station_words })}
              </li>
            )}
            {warnings.map((w) => (
              <li key={w}>
                <AlertTriangle size={16} aria-hidden="true" /> <span className="visually-hidden">{t('admin.vocabulary.pack.warningLabel')}: </span>
                {w}
              </li>
            ))}
            {c.empty_stations > 0 && (
              <li>
                <Info size={16} aria-hidden="true" /> {t('admin.vocabulary.pack.rule.empty', { count: c.empty_stations })}
              </li>
            )}
            {c.can_publish && warnings.length === 0 && c.empty_stations === 0 && <li>{t('admin.vocabulary.pack.ready')}</li>}
          </ul>
        </Card>
      )}

      <section aria-labelledby="pack-stations">
        <h2 id="pack-stations" className="av-h2">
          {t('admin.vocabulary.pack.stationsTitle')}
        </h2>
        <p className="visually-hidden" role="status">
          {live}
        </p>
        {stations.length === 0 ? (
          <p className="adm-note">{t('admin.vocabulary.pack.noStations')}</p>
        ) : (
          <ol className="av-stations">
            {stations.map((s, i) => {
              const sName = stationName(s)
              const expanded = open === s.id
              return (
                <li key={s.id} className={held?.id === s.id ? 'av-station is-held' : 'av-station'}>
                  <div className="av-station__row">
                    <Button
                      variant="ghost"
                      iconOnly
                      aria-label={t('admin.vocabulary.station.reorder', { name: sName })}
                      aria-pressed={held?.id === s.id}
                      onKeyDown={(e) => onGripKey(s, e)}
                      onClick={() => undefined}
                    >
                      <GripVertical size={18} aria-hidden="true" />
                    </Button>
                    <span className="av-station__pos" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="av-station__name">
                      <strong>{sName}</strong>
                      {s.renamed && (
                        <>
                          {' '}
                          <Badge size="sm">{t('admin.vocabulary.station.renamedTag')}</Badge>{' '}
                          <span className="adm-note">{nameOf(s.topic.name, s.topic.name_vi)}</span>
                        </>
                      )}
                      <div className="av-station__chips">
                        {s.words_count === 0 ? (
                          <Badge tone="warning" icon={<AlertTriangle size={14} />}>
                            {t('admin.vocabulary.station.none')}
                          </Badge>
                        ) : s.words_count < FEW_WORDS ? (
                          <Badge tone="warning" icon={<AlertTriangle size={14} />}>
                            {t('admin.vocabulary.station.few', { min: FEW_WORDS })} ({s.words_count})
                          </Badge>
                        ) : (
                          <Badge>{t('admin.vocabulary.station.wordsCount', { count: s.words_count })}</Badge>
                        )}
                        {published && s.learners_started > 0 && <span className="adm-note">{t('admin.vocabulary.station.learners', { count: s.learners_started })}</span>}
                      </div>
                    </div>
                    <div className="av-station__actions">
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-expanded={expanded}
                        aria-label={t('admin.vocabulary.station.preview', { name: sName })}
                        onClick={() => setOpen(expanded ? null : s.id)}
                      >
                        {expanded ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
                      </Button>
                      <Button variant="secondary" size="sm" to={`/admin/vocabulary/packs/${pack.id}/stations/${s.id}`}>
                        {t('admin.vocabulary.station.editWords')}
                      </Button>
                      <Menu
                        placement="bottom-end"
                        trigger={
                          <Button variant="ghost" size="sm" iconOnly aria-label={t('admin.vocabulary.station.menu', { name: sName })}>
                            <MoreVertical size={18} aria-hidden="true" />
                          </Button>
                        }
                      >
                        <MenuItem onSelect={() => setRenaming(s)}>{t('admin.vocabulary.station.renameTitle')}</MenuItem>
                        <MenuItem disabled={i === 0} onSelect={() => moveBy(s, -1)}>
                          {t('admin.vocabulary.types.moveUp')}
                        </MenuItem>
                        <MenuItem disabled={i === stations.length - 1} onSelect={() => moveBy(s, 1)}>
                          {t('admin.vocabulary.types.moveDown')}
                        </MenuItem>
                        <MenuItem
                          destructive
                          onSelect={() => {
                            setError(null)
                            setForceConfirm(false)
                            setRemoving(s)
                          }}
                        >
                          {t('admin.vocabulary.station.removeMenu')}
                        </MenuItem>
                      </Menu>
                    </div>
                  </div>
                  {expanded && (
                    <ul className="av-list av-station__preview">
                      {s.words.slice(0, PREVIEW_WORDS).map((w) => (
                        <li key={w.id} lang="en">
                          {w.word}
                        </li>
                      ))}
                      {s.words.length === 0 && <li>{t('admin.vocabulary.station.none')}</li>}
                      {s.words.length > PREVIEW_WORDS && <li>{t('admin.vocabulary.distribute.andMore', { count: s.words.length - PREVIEW_WORDS })}</li>}
                    </ul>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </section>

      {dialog === 'add' && <AddTopicModal pack={pack} onClose={() => setDialog(null)} onAdded={setLive} />}
      {dialog === 'distribute' && <DistributeDialog pack={pack} onClose={() => setDialog(null)} onDone={setLive} />}
      {dialog === 'edit' && <PackFormModal typeSlug={pack.type} pack={pack} onClose={() => setDialog(null)} />}
      {renaming && <RenameStationModal station={renaming} onClose={() => setRenaming(null)} />}
      <ConfirmDialog
        open={dialog === 'publish'}
        title={t('admin.vocabulary.pack.publishTitle')}
        description={t('admin.vocabulary.pack.publishText')}
        confirmLabel={t('admin.vocabulary.pack.publish')}
        loading={status.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => status.mutate({ status: 'PUBLISHED' })}
      >
        <ul className="av-list">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'unpublish'}
        title={t('admin.vocabulary.pack.unpublishTitle', { name })}
        description={t('admin.vocabulary.pack.unpublishText')}
        confirmLabel={t('admin.vocabulary.pack.unpublish')}
        loading={status.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => status.mutate({ status: 'DRAFT' })}
      >
        <p>{t('admin.vocabulary.packs.learnersStarted', { count: pack.learners_started })}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'archive'}
        title={t('admin.vocabulary.packs.archiveTitle', { name })}
        description={t('admin.vocabulary.packs.archiveText')}
        confirmLabel={t('admin.vocabulary.packs.archive')}
        destructive
        loading={archive.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => archive.mutate()}
      >
        <p>{t('admin.vocabulary.packs.learnersStarted', { count: pack.learners_started })}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        title={t('admin.vocabulary.station.removeTitle', { name: removing ? stationName(removing) : '' })}
        description={t('admin.vocabulary.station.removeText', { n: removing?.words_count ?? 0 })}
        confirmLabel={t('admin.vocabulary.station.removeConfirm')}
        destructive
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        {removing && (removing.learners_started > 0 || forceConfirm) && (
          <p>{t('admin.vocabulary.station.removeLearners', { count: removing.learners_started || errorCount(remove.error, 'learners_started') })}</p>
        )}
        <FormAlert message={error} />
      </ConfirmDialog>
    </div>
  )
}
