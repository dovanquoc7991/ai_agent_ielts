import { useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { bulkAddAdminStationWords, listAdminBankWords, listAdminVocabTypes, type StationWordsReport } from '../../../api'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Skeleton } from '../../../components/ui/Skeleton'
import { Checkbox, SearchField, Select } from '../../../components/ui/fields'
import { QueryError } from '../../../pages/QueryError'
import { useT } from '../../../i18n/i18nContext'
import { adminKeys } from '../keys'
import { useAdminMutation } from '../useAdminMutation'
import { FormAlert } from '../ui'
import { useErrorText, useLocalName } from './packShared'
import './adminVocab.css'

const PER_PAGE = 50

/** Pick bank words and add them at the end of a station. The selection is kept across pages and filters. */
export function BankPickerModal({
  packId,
  station,
  onClose,
  onCreate,
  onDone,
}: {
  packId: string
  station: { id: string; title: string }
  onClose: () => void
  onCreate: () => void
  onDone: (report: StationWordsReport) => void
}) {
  const { t } = useT()
  const nameOf = useLocalName()
  const errorText = useErrorText()
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [onlyNew, setOnlyNew] = useState(true)
  const [selected, setSelected] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const types = useQuery({ queryKey: adminKeys.list('vocab-types', {}), queryFn: ({ signal }) => listAdminVocabTypes(signal) })
  const bank = useInfiniteQuery({
    queryKey: ['admin', 'vocab-bank', packId, { q, type, onlyNew }],
    queryFn: ({ pageParam, signal }) =>
      listAdminBankWords({ q: q || undefined, type: type || undefined, pack: packId, not_in_pack: onlyNew, page: pageParam, per_page: PER_PAGE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    gcTime: 0,
  })
  const words = bank.data?.pages.flatMap((p) => p.data) ?? []

  const add = useAdminMutation(
    async (ids: string[]) => {
      // The endpoint takes up to 50 ids at a time; the reports are merged.
      const merged: StationWordsReport = { created: [], attached: [], skipped: [] }
      for (let i = 0; i < ids.length; i += PER_PAGE) {
        const r = await bulkAddAdminStationWords(station.id, { word_ids: ids.slice(i, i + PER_PAGE) })
        merged.created.push(...r.created)
        merged.attached.push(...r.attached)
        merged.skipped.push(...r.skipped)
      }
      return merged
    },
    {
      success: (r) => t('admin.vocabulary.words.added', { created: r.created.length + r.attached.length, skipped: r.skipped.length }),
      onSuccess: (r) => {
        onDone(r)
        onClose()
      },
      onError: (e) => setError(errorText(e)),
    },
  )
  const toggle = (id: string, on: boolean) => setSelected((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)))

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={t('admin.vocabulary.words.addFromBank')}
      dismissible={!add.isPending}
      footer={
        <>
          <span className="adm-note" role="status" aria-live="polite">
            {t('admin.vocabulary.words.selected', { count: selected.length })}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={add.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={add.isPending}
            disabled={selected.length === 0 || add.throttle.locked}
            onClick={() => {
              setError(null)
              add.mutate(selected)
            }}
          >
            {t('admin.vocabulary.words.addN', { count: selected.length })}
          </Button>
        </>
      }
    >
      <div className="av-form">
        <SearchField label={t('admin.vocabulary.words.search')} value={undefined} onDebouncedChange={setQ} loading={bank.isFetching && !bank.isFetchingNextPage} />
        <div className="adm-grid2">
          <Select
            label={t('admin.vocabulary.words.typeFilter')}
            value={type}
            options={[{ value: '', label: t('admin.vocabulary.words.allTypes') }, ...(types.data ?? []).map((x) => ({ value: x.id, label: nameOf(x.name_en, x.name_vi) }))]}
            onChange={(e) => setType(e.target.value)}
          />
          <Checkbox label={t('admin.vocabulary.words.onlyNotInPack')} checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
        </div>
        <FormAlert message={error} />
        {bank.isPending && (
          <div aria-busy="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} variant="text" />
            ))}
          </div>
        )}
        {bank.isError && <QueryError error={bank.error} onRetry={() => void bank.refetch()} />}
        {bank.isSuccess && words.length === 0 && (
          <div>
            <p>{t('admin.vocabulary.words.noMatch')}</p>
            <Button variant="secondary" onClick={onCreate}>
              {t('admin.vocabulary.words.create')}
            </Button>
          </div>
        )}
        {words.length > 0 && (
          <ul className="av-bank">
            {words.map((w) => {
              const elsewhere = w.station !== null
              const here = w.station?.id === station.id
              return (
                <li key={w.id}>
                  <Checkbox
                    label={`${w.word} (${w.part_of_speech})`}
                    description={[w.vietnamese_meaning, elsewhere ? (here ? t('admin.vocabulary.words.inThisStation') : t('admin.vocabulary.words.inStation', { name: w.station?.title ?? '' })) : '']
                      .filter(Boolean)
                      .join(' - ')}
                    disabled={elsewhere}
                    checked={selected.includes(w.id)}
                    onChange={(e) => toggle(w.id, e.target.checked)}
                  />
                  {w.also_in.length > 0 && (
                    <span className="av-bank__in">
                      {w.also_in.slice(0, 2).map((p) => (
                        <Badge key={p.id}>{p.name}</Badge>
                      ))}
                      {w.also_in.length > 2 && <Badge>+{w.also_in.length - 2}</Badge>}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {bank.hasNextPage && (
          <div>
            <Button variant="secondary" loading={bank.isFetchingNextPage} onClick={() => void bank.fetchNextPage()}>
              {t('admin.vocabulary.words.showMore')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
