import { useMemo, useState, type ReactNode } from 'react'
import { BookMarked, Layers, type LucideIcon } from 'lucide-react'
import { addDeckWord, type VocabAccent, type VocabDeckDetail } from '../../api'
import { useToast } from '../../components/ui'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { SearchField, Select } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useMyWords, useVocabDeck, useVocabDecks, useVocabMutation, useVocabSettings } from '../vocabulary/hooks'
import { PronounceButton } from '../vocabulary/PronounceButton'
import { useSpeech } from '../vocabulary/useSpeech'
import { Pager } from '../vocabulary/VocabularyShared'
import { ipaText } from '../vocabulary/vocabLogic'
import { entryView } from './deckEntries'
import './vocabReview.css'
import './addWords.css'
import { deckLabel } from './roadmap/levels'

const PER_PAGE = 8
type Source = 'mine' | 'deck'
type Picked = Record<string, string>

interface Row {
  ref: string
  term: string
  pos: string | null
  ipa: string | null
  meaning: string
  inDeck: boolean
}

interface SourceProps {
  onSpeak: (word: string) => void
  inDeck: ReadonlySet<string>
  accent: VocabAccent
  picked: Picked
  onToggle: (rows: Row[], on: boolean) => void
}

function WordList({ rows, picked, onToggle, onSpeak, empty }: { rows: Row[]; picked: Picked; onToggle: SourceProps['onToggle']; onSpeak: SourceProps['onSpeak']; empty: string }) {
  const { t } = useT()
  const open = rows.filter((r) => !r.inDeck)
  const chosen = open.filter((r) => r.ref in picked).length
  if (rows.length === 0) return <p className="aw__note">{empty}</p>
  return (
    <>
      <label className="aw__all">
        <span>{t('addWords.selectPage')}</span>
        <input
          type="checkbox"
          className="aw__check"
          ref={(el) => {
            if (el) el.indeterminate = chosen > 0 && chosen < open.length
          }}
          checked={open.length > 0 && chosen === open.length}
          disabled={open.length === 0}
          onChange={(e) => onToggle(open, e.target.checked)}
        />
      </label>
      <ul className="aw__list">
        {rows.map((r) => (
          <li key={r.ref} className="aw__row">
            <PronounceButton word={r.term} onSpeak={onSpeak} />
            <div className="vr-word__body">
              <p className="vr-word__head">
                <span className="vr-word__term">{r.term}</span>
                {r.pos && <span className="vr-word__pos">{r.pos}</span>}
                {r.ipa && <span className="vr-word__ipa">{r.ipa}</span>}
              </p>
              <p className="vr-word__meaning">{r.inDeck ? t('addWords.inDeck') : r.meaning}</p>
            </div>
            <input
              type="checkbox"
              className="aw__check"
              aria-label={r.term}
              checked={r.inDeck || r.ref in picked}
              disabled={r.inDeck}
              onChange={(e) => onToggle([r], e.target.checked)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}

function MySource({ inDeck, accent, picked, onToggle, onSpeak }: SourceProps) {
  const { t, locale } = useT()
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const words = useMyWords({ q: q.trim() || undefined, page, per_page: PER_PAGE, sort: 'alpha' })
  const rows: Row[] = (words.data?.data ?? []).map((w) => ({
    ref: w.id,
    term: w.term,
    pos: w.pos,
    ipa: w.word ? ipaText(w.word, accent) : null,
    meaning: w.kind === 'bank' && w.word ? ((locale === 'vi' ? w.word.meaning_vi : w.word.definition_en) ?? w.meaning) : w.meaning,
    inDeck: inDeck.has(w.id) || Boolean(w.word && inDeck.has(w.word.id)),
  }))
  return (
    <>
      <SearchField label={t('addWords.searchMine')} autoComplete="off" onDebouncedChange={(v) => { setQ(v); setPage(1) }} />
      <SourceBody query={words}>
        <WordList rows={rows} picked={picked} onToggle={onToggle} onSpeak={onSpeak} empty={t('vocabulary.decks.words.none')} />
        <Pager page={page} pageCount={words.data?.meta.last_page ?? 1} onChange={setPage} />
      </SourceBody>
    </>
  )
}

function DeckSource({ inDeck, accent, picked, onToggle, onSpeak }: SourceProps) {
  const { t, locale } = useT()
  const [deckId, setDeckId] = useState('')
  const decks = useVocabDecks({ per_page: 150 })
  const deck = useVocabDeck(deckId)
  const rows: Row[] = (deck.data?.words ?? []).flatMap((e) => {
    const v = entryView(e, locale)
    return v ? [{ ref: v.ref, term: v.term, pos: v.pos, ipa: v.word ? ipaText(v.word, accent) : null, meaning: v.meaning, inDeck: inDeck.has(v.ref) || Boolean(v.word && inDeck.has(v.word.id)) }] : []
  })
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
      {deckId && (
        <SourceBody query={deck}>
          <WordList rows={rows} picked={picked} onToggle={onToggle} onSpeak={onSpeak} empty={t('vocabulary.decks.words.deckEmpty')} />
        </SourceBody>
      )}
    </>
  )
}

/** Loading and error states shared by the three sources. */
function SourceBody({ query, children }: { query: { isPending: boolean; isError: boolean }; children: ReactNode }) {
  const { t } = useT()
  if (query.isError) return <p className="aw__note" role="alert">{t('vocabulary.decks.add.loadFailed')}</p>
  if (query.isPending) return <p className="aw__note">{t('common.loading')}</p>
  return <>{children}</>
}

/**
 * Add words to a custom deck: pick from your words, the word bank or another deck, across tabs, then add them all at once.
 * Words already in the deck are shown ticked and locked.
 */
export function AddWordsDialog({ deck, open, onClose }: { deck: VocabDeckDetail; open: boolean; onClose: () => void }) {
  if (!open) return null
  return <AddWordsInner deck={deck} onClose={onClose} />
}

function AddWordsInner({ deck, onClose }: { deck: VocabDeckDetail; onClose: () => void }) {
  const { t, locale } = useT()
  const toast = useToast()
  const [source, setSource] = useState<Source>('mine')
  const [picked, setPicked] = useState<Picked>({})
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const inDeck = useMemo(() => {
    const ids = new Set<string>()
    for (const e of deck.words) {
      const v = entryView(e, locale)
      if (v) {
        ids.add(v.ref)
        if (v.word) ids.add(v.word.id)
      }
    }
    return ids
  }, [deck.words, locale])
  const count = Object.keys(picked).length
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)

  const add = useVocabMutation(async (refs: string[]) => {
    let missed = 0
    for (const [i, ref] of refs.entries()) {
      setProgress({ done: i, total: refs.length })
      try {
        await addDeckWord(deck.id, ref)
      } catch {
        missed += 1
      }
    }
    return missed
  })

  const onToggle = (rows: Row[], on: boolean) =>
    setPicked((prev) => {
      const next = { ...prev }
      for (const r of rows) {
        if (on) next[r.ref] = r.term
        else delete next[r.ref]
      }
      return next
    })

  const submit = () =>
    add.mutate(Object.keys(picked), {
      onSuccess: (missed) => {
        if (missed > 0) toast.warning(t('addWords.partial', { failed: missed, total: count }))
        else toast.success(t('addWords.done', { count, deck: deck.title }))
        onClose()
      },
      onError: () => {
        setProgress(null)
        toast.error(t('vocabulary.decks.add.failed'))
      },
    })

  const tabs: { key: Source; label: string; icon: LucideIcon }[] = [
    { key: 'mine', label: t('vocabulary.decks.words.sourceMine'), icon: BookMarked },
    { key: 'deck', label: t('vocabulary.decks.words.sourceDeck'), icon: Layers },
  ]
  const props: SourceProps = { inDeck, accent: settings.accent, picked, onToggle, onSpeak: speech.speak }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('addWords.title', { deck: deck.title })}
      size="lg"
      dismissible={!add.isPending}
      footer={
        <>
          <span className="aw__count" role="status" aria-live="polite">
            {progress && add.isPending ? t('vocabulary.decks.words.progress', progress) : t('vocabulary.decks.words.selected', { count })}
          </span>
          {count > 0 && !add.isPending && (
            <Button variant="ghost" onClick={() => setPicked({})}>
              {t('addWords.clear')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={add.isPending}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submit} disabled={count === 0} loading={add.isPending}>
            {t('addWords.submit', { count })}
          </Button>
        </>
      }
    >
      <div className="aw">
        <nav className="aw__nav" aria-label={t('vocabulary.decks.words.sourceLabel')}>
          {tabs.map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" className="aw__tab" aria-pressed={source === key} onClick={() => setSource(key)}>
              <Icon size={18} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
        <div className="aw__main">
          {source === 'mine' ? <MySource {...props} /> : <DeckSource {...props} />}
        </div>
      </div>
    </Modal>
  )
}
