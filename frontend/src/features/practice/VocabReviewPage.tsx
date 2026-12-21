import { useState } from 'react'
import { ChevronLeft, Play, Plus } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { UserWord } from '../../api'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { TabPanel, Tabs } from '../../components/ui/Tabs'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { DeckFormModal } from '../vocabulary/DeckFormModal'
import { useMyWords, useVocabDecks, useVocabGroups, useVocabSettings } from '../vocabulary/hooks'
import { PronounceButton } from '../vocabulary/PronounceButton'
import { useSpeech } from '../vocabulary/useSpeech'
import { ipaText, userWordMeaning } from '../vocabulary/vocabLogic'
import { DeckItem, DeckSortMenu, type DeckSort } from './DeckItem'
import { ReviewBannerArt } from './PracticeArt'
import { WordSortMenu, type WordSort } from './WordSortMenu'
import { GroupArt } from './VocabGroupArt'
import { localName } from './roadmap/levels'
import './practice.css'
import './vocabReview.css'

const WORD_LIMIT = 6
const DECK_LIMIT = 6
const TABS = 'vr'
type Sort = WordSort

function WordRow({ uw, onSpeak }: { uw: UserWord; onSpeak: (word: string) => void }) {
  const { locale } = useT()
  const { settings } = useVocabSettings()
  const ipa = uw.word ? ipaText(uw.word, settings.accent) : null
  return (
    <li className="vr-word">
      <PronounceButton word={uw.term} onSpeak={onSpeak} />
      <div className="vr-word__body">
        <p className="vr-word__head">
          <span className="vr-word__term">{uw.term}</span>
          {uw.pos && <span className="vr-word__pos">{uw.pos}</span>}
          {ipa && <span className="vr-word__ipa">{ipa}</span>}
        </p>
        <p className="vr-word__meaning" lang={locale}>
          {userWordMeaning(uw, locale)}
        </p>
      </div>
    </li>
  )
}

/** The types of ready-made vocabulary (IELTS, TOEIC, Conversation...), as the server lists them. */
function GroupsCard() {
  const { t, locale } = useT()
  const groups = useVocabGroups()
  return (
    <Card as="section" className="vr-card" data-hue="sky" aria-labelledby="vr-groups-h">
      <h2 id="vr-groups-h" className="vr-card__title vr-groups__title">{t('vocabReview.groups.title')}</h2>
      {groups.isPending ? (
        <div className="vr-groups">
          <Skeleton height={190} />
          <Skeleton height={190} />
        </div>
      ) : groups.isError ? (
        <QueryError error={groups.error} onRetry={() => void groups.refetch()} retrying={groups.isFetching} />
      ) : groups.data.length === 0 ? (
        <EmptyState className="vr-empty" hideIcon title={t('vocabReview.groups.empty')} />
      ) : (
        <div className="vr-groups">
          {groups.data.map((g) => {
            const name = localName(g.name, g.name_vi, locale)
            const lead = localName(g.lead ?? '', g.lead_vi, locale)
            if (g.coming_soon) {
              return (
                <div key={g.slug} className="vr-group">
                  <GroupArt art={g.art} />
                  <div className="vr-group__foot">
                    <span className="vr-group__text">
                      <span className="vr-group__name">{name}</span>
                      {lead && <span className="vr-group__note">{lead}</span>}
                    </span>
                    <span className="vr-group__soon">{t('vocabReview.groups.soon')}</span>
                  </div>
                </div>
              )
            }
            return (
              <Link key={g.slug} to={`/dashboard/practice/vocabulary/${encodeURIComponent(g.slug)}`} className="vr-group">
                <GroupArt art={g.art} />
                <span className="vr-group__text">
                  <span className="vr-group__name">{name}</span>
                  <span className="vr-group__note">{t(g.topics_count === 1 ? 'vocabReview.groups.progressOne' : 'vocabReview.groups.progress', { topics: g.topics_count, percent: g.progress.percent })}</span>
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </Card>
  )
}

/** The learner's own decks, the first few as rows. */
function DecksPanel() {
  const { t } = useT()
  const navigate = useNavigate()
  const [sort, setSort] = useState<DeckSort>('newest')
  const [creating, setCreating] = useState(false)
  const decks = useVocabDecks({ scope: 'mine', sort, page: 1, per_page: DECK_LIMIT })
  const rows = decks.data?.data ?? []
  const total = decks.data?.meta.total ?? 0
  return (
    <>
      <div className="vr-card__head">
        <p className="vr-card__sub">{decks.data && t('vocabReview.decks.count', { count: total })}</p>
        <div className="vr-card__tools">
          <Button size="sm" leftIcon={<Plus size={16} aria-hidden="true" />} onClick={() => setCreating(true)}>
            {t('vocabReview.decks.create')}
          </Button>
          <DeckSortMenu value={sort} onChange={setSort} />
        </div>
      </div>
      {decks.isPending ? (
        <Skeleton height={220} />
      ) : decks.isError ? (
        <QueryError error={decks.error} onRetry={() => void decks.refetch()} retrying={decks.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState className="vr-empty" hideIcon title={t('vocabReview.decks.emptyMine.title')} description={t('vocabReview.decks.emptyMine.text')} />
      ) : (
        <>
          <ul className="vr-deck-rows" aria-label={t('vocabReview.decks.title')}>
            {rows.map((d) => (
              <DeckItem key={d.id} deck={d} layout="row" />
            ))}
          </ul>
          <div className="vr-card__foot">
            <Link to="/dashboard/practice/vocabulary/decks">{t('vocabReview.decks.viewAll')}</Link>
            <span>{t('vocabReview.decks.showing', { shown: rows.length, total })}</span>
          </div>
        </>
      )}
      <DeckFormModal open={creating} onClose={() => setCreating(false)} onDone={(d) => navigate(`/dashboard/practice/vocabulary/decks/${encodeURIComponent(d.id)}`)} />
    </>
  )
}

/** The learner's saved words, the first few. */
function WordsPanel({ sort, onSort, words }: { sort: Sort; onSort: (sort: Sort) => void; words: ReturnType<typeof useMyWords> }) {
  const { t } = useT()
  const { settings } = useVocabSettings()
  const speech = useSpeech(settings.accent, settings.speech_rate)
  const rows = words.data?.data ?? []
  const total = words.data?.counts.total ?? 0
  return (
    <>
      <div className="vr-card__head">
        <p className="vr-card__sub">{words.data && t('vocabReview.words.count', { count: total })}</p>
        <div className="vr-card__tools">
          <Button size="sm" to="/practice/flashcards?source=mine" disabled={total === 0} leftIcon={<Play size={16} aria-hidden="true" />}>
            {t('vocabReview.words.practice')}
          </Button>
          <WordSortMenu value={sort} onChange={onSort} />
        </div>
      </div>
      {!speech.supported && <p className="vr-note">{t('vocabulary.review.speechUnavailable')}</p>}
      {speech.state === 'error' && speech.supported && (
        <p className="vr-note" role="status">
          {t('vocabulary.review.speechFailed')}
        </p>
      )}
      {words.isPending ? (
        <Skeleton height={220} />
      ) : words.isError ? (
        <QueryError error={words.error} onRetry={() => void words.refetch()} retrying={words.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState
          className="vr-empty"
          hideIcon
          title={t('vocabReview.words.empty.title')}
          description={t('vocabReview.words.empty.text')}
        />
      ) : (
        <>
          <ul className="vr-words">
            {rows.map((uw) => (
              <WordRow key={uw.id} uw={uw} onSpeak={speech.speak} />
            ))}
          </ul>
          <div className="vr-card__foot">
            <Link to="/dashboard/practice/vocabulary/words">{t('vocabReview.words.viewAll')}</Link>
            <span>{t('vocabReview.words.showing', { shown: rows.length, total })}</span>
          </div>
        </>
      )}
    </>
  )
}

/** `/dashboard/practice/vocabulary`: review hub with the vocabulary groups and the learner's words and decks. */
export default function VocabReviewPage() {
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'decks' ? 'decks' : 'words'
  const [sort, setSort] = useState<Sort>('recent')
  const words = useMyWords({ sort, page: 1, per_page: WORD_LIMIT })
  /** Words that need review now; undefined until the list has loaded. */
  const dueCount = words.data ? (words.data.counts.due ?? 0) : undefined

  return (
    <div className="vr-page practice-page">
      <Seo title={t('vocabReview.seoTitle')} noindex canonicalPath={false} />
      <Link to="/dashboard/practice" className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t('vocabReview.back')}
      </Link>

      <header className="vr-banner">
        <div className="vr-banner__text">
          <h1 className="vr-banner__title">{t('vocabReview.title')}</h1>
          <p className="vr-banner__lead">{t('vocabReview.subtitle')}</p>
          <Button to="/practice/flashcards?source=review" leftIcon={<Play size={16} aria-hidden="true" />} disabled={dueCount === 0}>{t('vocabReview.start')}</Button>
          {dueCount === 0 && <p className="vr-banner__hint">{t('vocabReview.noneDue')}</p>}
        </div>
        <ReviewBannerArt className="vr-banner__art" />
      </header>

      <GroupsCard />

      <Card as="section" className="vr-card" data-hue="violet" aria-label={t('vocabReview.tabs.label')}>
        <Tabs
          idPrefix={TABS}
          ariaLabel={t('vocabReview.tabs.label')}
          value={tab}
          onChange={(id) => setParams(id === 'decks' ? { tab: 'decks' } : {}, { replace: true, preventScrollReset: true })}
          tabs={[
            { id: 'words', label: t('vocabReview.tabs.words') },
            { id: 'decks', label: t('vocabReview.tabs.decks') },
          ]}
        />
        <TabPanel idPrefix={TABS} id={tab}>
          {tab === 'decks' ? <DecksPanel /> : <WordsPanel sort={sort} onSort={setSort} words={words} />}
        </TabPanel>
      </Card>
    </div>
  )
}
