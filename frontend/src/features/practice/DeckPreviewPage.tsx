import { useState } from 'react'
import { ChevronLeft, ListChecks, Pencil, Play } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { DeckFormModal } from '../vocabulary/DeckFormModal'
import { useVocabDeck, useVocabSettings } from '../vocabulary/hooks'
import { PronounceButton } from '../vocabulary/PronounceButton'
import { useSpeech } from '../vocabulary/useSpeech'
import { ipaText } from '../vocabulary/vocabLogic'
import { entryView } from './deckEntries'
import { PracticeDeckCover } from './PracticeDeckCover'
import './practice.css'
import './vocabReview.css'
import './deckPreview.css'

/** Sample size: enough to recognise the deck without turning the preview into the detail page. */
const PREVIEW_WORDS = 5

/** A deck at a glance: cover, a few of its words and the ways to go on (practice, or the full deck). */
export default function DeckPreviewPage() {
  const { t, locale } = useT()
  const { deckId = '' } = useParams()
  const deck = useVocabDeck(deckId)
  const [editing, setEditing] = useState(false)
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)
  const wordsPath = `/dashboard/practice/vocabulary/decks/${encodeURIComponent(deckId)}/words`
  const data = deck.data
  const rows = (data?.words ?? []).map((e) => entryView(e, locale)).filter((r) => r !== null)

  return (
    <div className="vr-page practice-page">
      <Seo title={data?.title ?? t('vocabReview.seoTitle')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice/vocabulary" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('deckPreview.back')}
      </Link>

      {deck.isPending ? (
        <Skeleton height={220} />
      ) : deck.isError || !data ? (
        <QueryError error={deck.error} onRetry={() => void deck.refetch()} />
      ) : (
        <>
          <section className="dp-head" aria-label={data.title}>
            <PracticeDeckCover url={data.cover_url} className="dp-head__cover" />
            <div className="dp-head__body">
              <h1 className="dp-head__title">{data.title}</h1>
              <p className="dp-head__meta">{t('vocabulary.decks.wordCount', { count: data.word_count })}</p>
              {data.description && <p className="dp-head__desc">{data.description}</p>}
              <div className="dp-head__actions">
                <Button to={`/practice/flashcards?deck=${deckId}`} disabled={rows.length === 0} leftIcon={<Play size={16} aria-hidden="true" />}>{t('deckPreview.practice')}</Button>
                <Button variant="secondary" to={wordsPath} leftIcon={<ListChecks size={16} aria-hidden="true" />}>
                  {t('deckPreview.details')}
                </Button>
                {data.kind === 'PERSONAL' && (
                  <Button variant="secondary" leftIcon={<Pencil size={16} aria-hidden="true" />} onClick={() => setEditing(true)}>
                    {t('deckWords.edit')}
                  </Button>
                )}
              </div>
            </div>
          </section>

          <Card as="section" className="vr-card" data-hue="violet" aria-labelledby="dp-words-h">
            <div className="dp-words__head">
              <h2 id="dp-words-h" className="dp-words__title">{t('deckPreview.words')}</h2>
              <span className="dp-words__count">
                {t('deckPreview.shown', { shown: Math.min(rows.length, PREVIEW_WORDS), total: data.word_count })}
              </span>
            </div>
            {rows.length === 0 ? (
              <EmptyState hideIcon title={t('deckPreview.empty')} />
            ) : (
              <>
                <ul className="vr-words">
                  {rows.slice(0, PREVIEW_WORDS).map((r) => {
                    const ipa = r.word ? ipaText(r.word, settings.accent) : null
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
                      </li>
                    )
                  })}
                </ul>
                {data.word_count > PREVIEW_WORDS && (
                  <Link to={wordsPath} className="dp-words__more">
                    {t('deckPreview.seeAll', { count: data.word_count })}
                  </Link>
                )}
              </>
            )}
          </Card>
          {data.kind === 'PERSONAL' && <DeckFormModal deck={data} open={editing} onClose={() => setEditing(false)} />}
        </>
      )}
    </div>
  )
}
