import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Sparkles } from 'lucide-react'
import { Link, useParams } from 'react-router'
import {
  deleteAdminVocabWord,
  getAdminVocabPack,
  isApiError,
  moveAdminStationWord,
  orderAdminStationWords,
  removeAdminStationWord,
  type AdminPackWord,
  type StationWordsReport,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { DataTable, type DataColumn, type RowAction } from '../../../components/ui/DataTable'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ConfirmDialog, Modal } from '../../../components/ui/Modal'
import { Skeleton } from '../../../components/ui/Skeleton'
import { Select } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { moveItem } from '../reorder'
import { useAdminMutation } from '../useAdminMutation'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { AiWordsModal } from './AiWordsModal'
import { BankPickerModal } from './BankPickerModal'
import { WordModal } from './WordModal'
import { useStationName } from './PackDialogs'
import { useErrorText, useLocalName } from './packShared'
import '../../../pages/pages.css'
import './adminVocab.css'

const FEW_WORDS = 5
const PACKS_SHOWN = 5

type Dialog = 'bank' | 'create' | 'ai' | null

/** The words of one station: add from the word bank, create, AI draft, reorder, move, remove from the station, or delete from the bank. */
export default function AdminVocabStationPage() {
  const { packId = '', stationId = '' } = useParams()
  const { t, locale } = useT()
  const nameOf = useLocalName()
  const stationName = useStationName()
  const errorText = useErrorText()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [editing, setEditing] = useState<AdminPackWord | null>(null)
  const [moving, setMoving] = useState<AdminPackWord | null>(null)
  const [removing, setRemoving] = useState<AdminPackWord | null>(null)
  const [deleting, setDeleting] = useState<AdminPackWord | null>(null)
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<StationWordsReport | null>(null)
  const query = useQuery({ queryKey: adminKeys.detail('vocab-packs', packId), queryFn: ({ signal }) => getAdminVocabPack(packId, signal) })

  const fail = (e: unknown) => setError(errorText(e))
  const order = useAdminMutation((ids: string[]) => orderAdminStationWords(stationId, ids), { onError: fail })
  const remove = useAdminMutation((w: AdminPackWord) => removeAdminStationWord(stationId, w.id), {
    success: t('admin.vocabulary.words.removed'),
    onSuccess: () => setRemoving(null),
    onError: (e) => {
      setRemoving(null)
      fail(e)
    },
  })
  const destroy = useAdminMutation((w: AdminPackWord) => deleteAdminVocabWord(w.id), {
    success: t('admin.vocabulary.words.deleted'),
    onSuccess: () => setDeleting(null),
    onError: (e) => {
      setDeleting(null)
      fail(e)
    },
  })
  const move = useAdminMutation((v: { word: AdminPackWord; to: string }) => moveAdminStationWord(stationId, v.word.id, v.to), {
    success: t('admin.vocabulary.words.moved'),
    onSuccess: () => setMoving(null),
    onError: (e) => {
      setMoving(null)
      fail(e)
    },
  })

  if (query.isPending) return <Skeleton variant="card" height={320} />
  const pack = query.data
  const station = pack?.stations.find((s) => s.id === stationId)
  if (query.isError || !pack || !station) {
    const notFound = !query.isError || (isApiError(query.error) && query.error.status === 404)
    return (
      <ErrorState
        variant={notFound ? '404' : 'inline'}
        title={notFound ? t('admin.vocabulary.station.notFound') : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={t('common.tryAgain')}
        actions={<Link to={`/admin/vocabulary/packs/${packId}`}>{t('admin.vocabulary.station.backToPack')}</Link>}
      />
    )
  }

  const packName = nameOf(pack.name_en, pack.name_vi)
  const name = stationName(station)
  const words = station.words
  const others = pack.stations.filter((s) => s.id !== stationId)
  const impact = pack.status === 'PUBLISHED' && pack.learners_started > 0
  const reorder = (w: AdminPackWord, dir: -1 | 1) => {
    setError(null)
    const i = words.indexOf(w)
    order.mutate(moveItem(words, i, i + dir).map((x) => x.id))
  }
  const packsOf = (w: AdminPackWord) => {
    const names = [packName, ...w.also_in.map((p) => p.name)]
    return names.length > PACKS_SHOWN ? `${names.slice(0, PACKS_SHOWN).join(', ')} ${t('admin.vocabulary.distribute.andMoreInline', { count: names.length - PACKS_SHOWN })}` : names.join(', ')
  }

  const columns: DataColumn<AdminPackWord>[] = [
    { key: 'position', header: t('admin.vocabulary.words.position'), priority: 1, align: 'end', render: (w) => words.indexOf(w) + 1 },
    { key: 'word', header: t('admin.vocabulary.topic.columns.word'), priority: 1, isPrimary: true, render: (w) => <span lang="en">{w.word}</span> },
    { key: 'part_of_speech', header: t('admin.vocabulary.topic.columns.pos'), priority: 2 },
    {
      key: 'meaning',
      header: t('admin.vocabulary.words.meaning'),
      priority: 1,
      render: (w) => <span lang={locale === 'vi' ? 'vi' : 'en'}>{locale === 'vi' ? w.vietnamese_meaning : w.english_definition}</span>,
    },
    {
      key: 'also_in',
      header: t('admin.vocabulary.words.alsoIn'),
      priority: 3,
      render: (w) => (
        <span className="av-bank__in">
          {w.also_in.slice(0, 2).map((p) => (
            <Badge key={p.id}>{p.name}</Badge>
          ))}
          {w.also_in.length > 2 && <Badge>+{w.also_in.length - 2}</Badge>}
        </span>
      ),
    },
  ]
  const actions = (w: AdminPackWord): RowAction[] => {
    const i = words.indexOf(w)
    return [
      { label: t('admin.vocabulary.topic.edit'), onSelect: () => setEditing(w) },
      { label: t('admin.vocabulary.types.moveUp'), disabled: i === 0, onSelect: () => reorder(w, -1) },
      { label: t('admin.vocabulary.types.moveDown'), disabled: i === words.length - 1, onSelect: () => reorder(w, 1) },
      {
        label: others.length === 0 ? t('admin.vocabulary.words.noOtherStation') : t('admin.vocabulary.words.moveMenu'),
        disabled: others.length === 0,
        onSelect: () => {
          setTarget('')
          setMoving(w)
        },
      },
      { label: t('admin.vocabulary.words.removeMenu'), onSelect: () => setRemoving(w) },
      { label: t('admin.vocabulary.words.deleteMenu'), destructive: true, onSelect: () => setDeleting(w) },
    ]
  }
  const addButtons = (
    <>
      <Button onClick={() => setDialog('bank')}>{t('admin.vocabulary.words.addFromBank')}</Button>
      <Button variant="secondary" onClick={() => setDialog('create')}>
        {t('admin.vocabulary.words.create')}
      </Button>
      <Button variant="secondary" leftIcon={<Sparkles size={16} aria-hidden="true" />} onClick={() => setDialog('ai')}>
        {t('admin.vocabulary.words.aiDraft')}
      </Button>
    </>
  )

  return (
    <div className="stack">
      <AdminSeo title={name} />
      <AdminPageHeader
        title={name}
        actions={addButtons}
        breadcrumb={[
          { label: t('admin.vocabulary.title'), to: '/admin/vocabulary' },
          { label: t('admin.vocabulary.types.title'), to: '/admin/vocabulary/types' },
          { label: packName, to: `/admin/vocabulary/packs/${pack.id}` },
          { label: name },
        ]}
      />
      <div className="adm-actions">
        {words.length === 0 ? (
          <Badge tone="warning" icon={<AlertTriangle size={14} />}>
            {t('admin.vocabulary.station.none')}
          </Badge>
        ) : words.length < FEW_WORDS ? (
          <Badge tone="warning" icon={<AlertTriangle size={14} />}>
            {t('admin.vocabulary.station.few', { min: FEW_WORDS })} ({words.length})
          </Badge>
        ) : (
          <Badge>{t('admin.vocabulary.station.wordsCount', { count: words.length })}</Badge>
        )}
      </div>
      {impact && (
        <Alert tone="warning" role="status">
          {t('admin.vocabulary.pack.impact', { count: pack.learners_started })}
        </Alert>
      )}
      <FormAlert message={error} />
      {report && (
        <Alert tone="info" role="status" onDismiss={() => setReport(null)}>
          <p>{t('admin.vocabulary.words.added', { created: report.created.length + report.attached.length, skipped: report.skipped.length })}</p>
          {report.attached.length > 0 && <p>{t('admin.vocabulary.words.existingAttached')}</p>}
          {report.skipped.length > 0 && (
            <ul className="av-list">
              {report.skipped.map((s) => (
                <li key={`${s.id}-${s.reason}`}>
                  {s.word}: {s.message}
                </li>
              ))}
            </ul>
          )}
        </Alert>
      )}
      <DataTable
        caption={t('admin.vocabulary.words.caption', { station: name })}
        columns={columns}
        rows={words}
        rowKey={(w) => w.id}
        rowActions={actions}
        emptyState={<EmptyState art="words" title={t('admin.vocabulary.words.empty')} description={t('admin.vocabulary.words.emptyText')} action={<div className="adm-actions">{addButtons}</div>} />}
      />

      {dialog === 'bank' && (
        <BankPickerModal
          packId={pack.id}
          station={{ id: station.id, title: name }}
          onClose={() => setDialog(null)}
          onCreate={() => setDialog('create')}
          onDone={setReport}
        />
      )}
      {dialog === 'create' && <WordModal stationId={station.id} word={null} onClose={() => setDialog(null)} />}
      {dialog === 'ai' && <AiWordsModal stationId={station.id} excluded={words.length} onClose={() => setDialog(null)} />}
      {editing && <WordModal stationId={station.id} word={editing} onClose={() => setEditing(null)} />}

      <Modal
        open={moving !== null}
        onClose={() => setMoving(null)}
        title={t('admin.vocabulary.words.moveTitle', { word: moving?.word ?? '' })}
        size="sm"
        dismissible={!move.isPending}
        footer={
          <>
            <Button variant="secondary" onClick={() => setMoving(null)} disabled={move.isPending}>
              {t('common.cancel')}
            </Button>
            <Button loading={move.isPending} disabled={!target || move.throttle.locked} onClick={() => moving && move.mutate({ word: moving, to: target })}>
              {t('admin.vocabulary.words.moveButton')}
            </Button>
          </>
        }
      >
        <div className="av-form">
          <p>{t('admin.vocabulary.words.moveText')}</p>
          <Select
            label={t('admin.vocabulary.words.moveTo')}
            value={target}
            options={others.map((s) => ({ value: s.id, label: `${stationName(s)} (${s.words_count})` }))}
            onChange={(e) => setTarget(e.target.value)}
          />
        </div>
      </Modal>
      <ConfirmDialog
        open={removing !== null}
        title={t('admin.vocabulary.words.removeTitle', { word: removing?.word ?? '' })}
        description={t('admin.vocabulary.words.removeText')}
        confirmLabel={t('admin.vocabulary.words.removeConfirm')}
        destructive
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        {impact && <p>{t('admin.vocabulary.packs.learnersStarted', { count: pack.learners_started })}</p>}
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting !== null}
        title={t('admin.vocabulary.words.deleteTitle', { word: deleting?.word ?? '' })}
        description={deleting ? t('admin.vocabulary.words.deleteText', { packs: packsOf(deleting) }) : undefined}
        confirmLabel={t('admin.vocabulary.words.deleteMenu')}
        destructive
        loading={destroy.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && destroy.mutate(deleting)}
      />
    </div>
  )
}
