import { useState } from 'react'
import { ChevronLeft, Heart, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { removeDeckWord } from '../../api'
import { useToast } from '../../components/ui'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { AddWordsDialog } from './AddWordsDialog'
import { AddToDeckMenu } from '../vocabulary/AddToDeckMenu'
import { DeckFormModal } from '../vocabulary/DeckFormModal'
import { useSaveToggle, useVocabDeck, useVocabMutation, useVocabSettings } from '../vocabulary/hooks'
import { PronounceButton } from '../vocabulary/PronounceButton'
import { useSpeech } from '../vocabulary/useSpeech'
import { ipaText } from '../vocabulary/vocabLogic'
import { entryView } from './deckEntries'
import { stageName } from './roadmap/levels'
import './practice.css'
import './vocabReview.css'
import './deckWords.css'

/** Every word of a deck as a list: pronounce, save to "Your words", add to a custom deck, and (custom decks) remove. */
export default function DeckWordsPage() {
  const { t, locale } = useT()
  const toast = useToast()
  const { deckId = '' } = useParams()
  const deck = useVocabDeck(deckId)
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)
  const { toggle, pendingId } = useSaveToggle()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const remove = useVocabMutation((ref: string) => removeDeckWord(deckId, ref))
  const data = deck.data
  const mine = data?.kind === 'PERSONAL'
  const title = data && stageName(data, locale)
  const rows = (data?.words ?? []).map((e) => entryView(e, locale)).filter((r) => r !== null)
  const savedCount = rows.filter((r) => r.saved).length

  return (
    <div className="vr-page practice-page">
      <Seo title={title ?? t('vocabReview.seoTitle')} noindex canonicalPath={false} />
      <Link to={`/dashboard/practice/vocabulary/decks/${encodeURIComponent(deckId)}`} className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {title ?? t('deckPreview.back')}
      </Link>

      {deck.isPending ? (
        <Skeleton height={220} />
      ) : deck.isError || !data ? (
        <QueryError error={deck.error} onRetry={() => void deck.refetch()} />
      ) : (
        <>
          <header className="dw-head">
            <div>
              <h1 className="dw-head__title">{title}</h1>
              <p className="dw-head__meta">{t('deckWords.summary', { count: rows.length, saved: savedCount })}</p>
            </div>
            <div className="dw-head__actions">
              {mine && (
                <Button variant="secondary" leftIcon={<Pencil size={16} aria-hidden="true" />} onClick={() => setEditing(true)}>
                  {t('deckWords.edit')}
                </Button>
              )}
              {mine && (
                <Button variant="secondary" leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setAdding(true)}>
                  {t('deckWords.add')}
                </Button>
              )}
              <Button to={`/practice/flashcards?deck=${deckId}`} disabled={rows.length === 0} leftIcon={<Play size={16} aria-hidden="true" />}>{t('deckWords.practice')}</Button>
            </div>
          </header>

          <Card as="section" className="vr-card" data-hue="violet" aria-label={t('deckWords.listLabel')}>
            {rows.length === 0 ? (
              <EmptyState hideIcon title={t('deckPreview.empty')} />
            ) : (
              <ul className="vr-words">
                {rows.map((r) => {
                  const ipa = r.word ? ipaText(r.word, settings.accent) : null
                  const canToggle = r.word !== null && !(r.saved && !r.word.user_word_id)
                  return (
                    <li key={r.key} className="vr-word">
                      <PronounceButton word={r.term} onSpeak={speech.speak} />
                      <div className="vr-word__body">
                        <p className="vr-word__head">
                          <span className="vr-word__term">{r.term}</span>
                          {r.pos && <span className="vr-word__pos">{r.pos}</span>}
                          {ipa && <span className="vr-word__ipa">{ipa}</span>}
                        </p>
                        <p className="vr-word__meaning" lang={locale}>{r.meaning}</p>
                      </div>
                      <div className="dw-row__actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          className={r.saved ? 'dw-heart is-saved' : 'dw-heart'}
                          aria-pressed={r.saved}
                          aria-label={`${t(r.saved ? 'vocabulary.card.saved' : 'vocabulary.card.save')}: ${r.term}`}
                          disabled={!canToggle}
                          loading={pendingId !== null && pendingId === r.word?.id}
                          onClick={() => r.word && toggle(r.word)}
                        >
                          <Heart size={20} fill={r.saved ? 'currentColor' : 'none'} aria-hidden="true" />
                        </Button>
                        <AddToDeckMenu wordRef={r.ref} term={r.term} iconOnly />
                        {mine && (
                          <Button
                            variant="ghost"
                            size="sm"
                            iconOnly
                            aria-label={`${t('deckWords.remove')}: ${r.term}`}
                            onClick={() =>
                              remove.mutate(r.ref, {
                                onSuccess: () => toast.success(t('deckWords.removed', { word: r.term })),
                                onError: () => toast.error(t('vocabulary.deck.failed')),
                              })
                            }
                          >
                            <Trash2 size={20} aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
          {mine && <AddWordsDialog deck={data} open={adding} onClose={() => setAdding(false)} />}
          {mine && <DeckFormModal deck={data} open={editing} onClose={() => setEditing(false)} />}
        </>
      )}
    </div>
  )
}
