import { useState } from 'react'
import type { DeckEntry } from '../../api'
import { Checkbox, Select, SearchField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import type { Locale } from '../../i18n/types'
import { useMyWords, useVocabDeck, useVocabDecks } from './hooks'
import { Pager } from './VocabularyShared'
import { userWordMeaning } from './vocabLogic'
import { deckLabel } from '../practice/roadmap/levels'

const PICKER_PER_PAGE = 6
type Source = 'mine' | 'deck'
type Picked = Record<string, string>
interface PickerRow {
  ref: string
  term: string
  meaning: string | null
}

/** A deck entry as a pickable row. `ref` is the public id the add-word endpoint takes (bank word or saved word). */
function entryRow(e: DeckEntry, locale: Locale): PickerRow | null {
  if (e.word) return { ref: e.word.id, term: e.word.headword, meaning: locale === 'vi' ? (e.word.meaning_vi ?? e.word.definition_en) : (e.word.definition_en ?? e.word.meaning_vi) }
  if (e.user_word) return { ref: e.user_word.id, term: e.user_word.term, meaning: userWordMeaning(e.user_word, locale) }
  return null
}

/** Words of one existing deck with a "Select all" toggle. */
function DeckSource({ selected, toggle, setMany }: { selected: Picked; toggle: (ref: string, term: string, on: boolean) => void; setMany: (rows: PickerRow[], on: boolean) => void }) {
  const { t, locale } = useT()
  const [deckId, setDeckId] = useState('')
  const decks = useVocabDecks({ per_page: 150 })
  const deck = useVocabDeck(deckId)
  const rows = (deck.data?.words ?? []).flatMap((e) => entryRow(e, locale) ?? [])
  const picked = rows.filter((r) => r.ref in selected).length
  return (
    <>
      <Select
        label={t('vocabulary.decks.words.deckSelect')}
        placeholder={t('vocabulary.decks.words.deckPlaceholder')}
        value={deckId}
        options={(decks.data?.data ?? []).map((d) => ({ value: d.id, label: deckLabel(d, locale, t) }))}
        error={decks.isError ? t('vocabulary.decks.words.deckLoadFailed') : undefined}
        onChange={(e) => setDeckId(e.target.value)}
      />
      {deckId &&
        (deck.isError ? (
          <p className="deck-picker__note" role="alert">
            {t('vocabulary.decks.add.loadFailed')}
          </p>
        ) : deck.isPending ? (
          <p className="deck-picker__note">{t('common.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="deck-picker__note">{t('vocabulary.decks.words.deckEmpty')}</p>
        ) : (
          <>
            <Checkbox
              className="deck-picker__all"
              label={t('vocabulary.decks.words.selectAll')}
              checked={picked === rows.length}
              indeterminate={picked > 0 && picked < rows.length}
              onChange={(e) => setMany(rows, e.target.checked)}
            />
            <ul className="deck-picker__list" aria-label={t('vocabulary.decks.words.deckListLabel')}>
              {rows.map((r) => (
                <li key={r.ref}>
                  <Checkbox label={r.term} description={r.meaning ?? undefined} checked={r.ref in selected} onChange={(e) => toggle(r.ref, r.term, e.target.checked)} />
                </li>
              ))}
            </ul>
          </>
        ))}
    </>
  )
}

/** Multi-select of words from the learner's saved words (search + pager) or from an existing deck. `selected` maps the public id to the term, across both sources. */
export function DeckWordPicker({ selected, onChange, disabled }: { selected: Picked; onChange: (next: Picked) => void; disabled?: boolean }) {
  const { t } = useT()
  const [source, setSource] = useState<Source>('mine')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const words = useMyWords({ q: q.trim() || undefined, page, per_page: PICKER_PER_PAGE })
  const rows = words.data?.data ?? []
  const count = Object.keys(selected).length
  // Keyed by the public id only: a bank word and the learner's saved copy of it are different refs and both stay.
  const toggle = (id: string, term: string, on: boolean) => {
    const next = { ...selected }
    if (on) next[id] = term
    else delete next[id]
    onChange(next)
  }
  const setMany = (list: PickerRow[], on: boolean) => {
    const next = { ...selected }
    for (const r of list) {
      if (on) next[r.ref] = r.term
      else delete next[r.ref]
    }
    onChange(next)
  }
  return (
    <fieldset className="deck-picker" disabled={disabled}>
      <legend>{t('vocabulary.decks.words.title')}</legend>
      <div className="deck-picker__source" role="group" aria-label={t('vocabulary.decks.words.sourceLabel')}>
        {(['mine', 'deck'] as const).map((key) => (
          <button key={key} type="button" className="deck-picker__tab" aria-pressed={source === key} onClick={() => setSource(key)}>
            {t(key === 'mine' ? 'vocabulary.decks.words.sourceMine' : 'vocabulary.decks.words.sourceDeck')}
          </button>
        ))}
      </div>
      <p className="deck-picker__count" role="status" aria-live="polite">
        {t('vocabulary.decks.words.selected', { count })}
      </p>
      {source === 'deck' ? (
        <DeckSource selected={selected} toggle={toggle} setMany={setMany} />
      ) : (
        <>
          <SearchField
            label={t('vocabulary.decks.words.search')}
            autoComplete="off"
            onDebouncedChange={(v) => {
              setQ(v)
              setPage(1)
            }}
          />
          {words.isError ? (
            <p className="deck-picker__note" role="alert">
              {t('vocabulary.decks.add.loadFailed')}
            </p>
          ) : words.isPending ? (
            <p className="deck-picker__note">{t('common.loading')}</p>
          ) : rows.length === 0 ? (
            <p className="deck-picker__note">{t(q.trim() ? 'vocabulary.decks.words.none' : 'vocabulary.decks.words.empty')}</p>
          ) : (
            <ul className="deck-picker__list" aria-label={t('vocabulary.decks.words.listLabel')}>
              {rows.map((w) => (
                <li key={w.id}>
                  <Checkbox label={w.term} description={w.meaning} checked={w.id in selected} onChange={(e) => toggle(w.id, w.term, e.target.checked)} />
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pageCount={words.data?.meta.last_page ?? 1} onChange={setPage} />
        </>
      )}
    </fieldset>
  )
}
