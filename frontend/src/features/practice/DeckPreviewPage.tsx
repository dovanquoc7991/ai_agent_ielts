import { useState } from 'react'
import { Check, ChevronLeft, ClipboardCheck, ListChecks, Lock, Pencil, Play } from 'lucide-react'
import { Link, useParams } from 'react-router'
import type { DeckStep } from '../../api'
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
import { nextStep, stepNameKey, stepPracticePath } from './deckSteps'
import { PracticeDeckCover } from './PracticeDeckCover'
import { stageName } from './roadmap/levels'
import { StationPicture } from './roadmap/StationPicture'
import './practice.css'
import './vocabReview.css'
import './deckPreview.css'

/** Sample size: enough to recognise the deck without turning the preview into the detail page. */
const PREVIEW_WORDS = 5

/** The sessions and quizzes of a stage in order: finished, open and still locked. */
function StepsCard({ deckId, steps }: { deckId: string; steps: DeckStep[] }) {
  const { t } = useT()
  const next = nextStep(steps)
  const firstLocked = steps.find((s) => !s.unlocked)
  const score = (s: DeckStep) => t('deckSteps.score', { correct: s.best_correct ?? 0, total: s.best_total ?? 0 })
  /** Which sessions a quiz goes over: those with words in its range. */
  const quizInfo = (quiz: DeckStep) => {
    const covered = steps.filter((s) => s.kind === 'SESSION' && s.from >= quiz.from && s.to <= quiz.to).map((s) => s.number)
    const [from, to] = [covered[0], covered[covered.length - 1]]
    return t(from === to ? 'deckSteps.quizInfoOne' : 'deckSteps.quizInfo', { count: quiz.questions, from, to })
  }
  return (
    <Card as="section" className="vr-card" data-hue="teal" aria-labelledby="dp-steps-h">
      <h2 id="dp-steps-h" className="dp-words__title">{t('deckSteps.title')}</h2>
      <ol className="dp-steps">
        {steps.map((s, i) => {
          const name = t(stepNameKey(s), { n: s.number })
          const now = s === next
          const Icon = s.completed ? Check : s.kind === 'QUIZ' ? ClipboardCheck : now ? Play : Lock
          return (
            <li key={`${s.kind}${s.number}`} className={`dp-step${s.completed ? ' is-done' : now ? ' is-next' : ''}`}>
              <span className="dp-step__icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <div className="dp-step__body">
                <p className="dp-step__name">{name}</p>
                <p className="dp-step__info">
                  {s.kind === 'QUIZ' ? quizInfo(s) : t('deckSteps.sessionInfo', { count: s.questions, from: s.from, to: s.to })}
                </p>
              </div>
              {s.completed ? (
                // The score also leads back into the step, to practise it again.
                <Link to={stepPracticePath(deckId, s)} className="dp-step__score" aria-label={`${score(s)}. ${t('deckSteps.restart', { step: name })}`}>
                  {score(s)}
                </Link>
              ) : now ? (
                <Button size="sm" variant="secondary" to={stepPracticePath(deckId, s)} aria-label={`${t('deckSteps.start')}: ${name}`}>
                  {t('deckSteps.start')}
                </Button>
              ) : (
                s === firstLocked && i > 0 && <span className="dp-step__info">{t('deckSteps.locked', { step: t(stepNameKey(steps[i - 1]), { n: steps[i - 1].number }).toLowerCase() })}</span>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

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
  const steps = data?.steps ?? []
  const current = nextStep(steps) ?? steps[0]
  const title = data && stageName(data, locale)
  const isStage = data?.kind === 'SYSTEM'
  const level = isStage ? (data.ielts_level ?? 'FUNDAMENTAL') : null
  const rows = (data?.words ?? []).map((e) => entryView(e, locale)).filter((r) => r !== null)

  return (
    <div className="vr-page practice-page">
      <Seo title={title ?? t('vocabReview.seoTitle')} noindex canonicalPath={false} />
      <Link to={isStage ? (data.group && data.pack ? `/dashboard/practice/vocabulary/${encodeURIComponent(data.group)}/${encodeURIComponent(data.pack)}` : `/dashboard/practice/vocabulary/ielts${data.ielts_level ? `?level=${data.ielts_level.toLowerCase()}` : ''}`) : '/dashboard/practice/vocabulary?tab=decks'} className="vr-back">
        <ChevronLeft size={18} aria-hidden="true" />
        {t(isStage ? 'deckSteps.back' : 'deckPreview.back')}
      </Link>

      {deck.isPending ? (
        <Skeleton height={220} />
      ) : deck.isError || !data ? (
        <QueryError error={deck.error} onRetry={() => void deck.refetch()} />
      ) : (
        <>
          <section className={level ? 'dp-head dp-head--stage' : 'dp-head'} aria-label={title}>
            {level ? (
              <div className="dp-head__station">
                <StationPicture topic={data.topic} level={level} percent={data.progress?.percent ?? 0} status={data.progress?.status ?? 'NOT_STARTED'} />
              </div>
            ) : (
              <PracticeDeckCover url={data.cover_url} className="dp-head__cover" />
            )}
            <div className="dp-head__body">
              <div className="dp-head__name">
                <h1 className="dp-head__title">{title}</h1>
                {level && <p className="dp-head__level">{t(`vocabRoadmap.level.${level}`)}</p>}
              </div>
              <p className="dp-head__meta">{t('vocabulary.decks.wordCount', { count: data.word_count })}</p>
              {data.description && <p className="dp-head__desc">{data.description}</p>}
              <div className="dp-head__actions">
                {current ? (
                  <Button to={stepPracticePath(deckId, current)} leftIcon={<Play size={16} aria-hidden="true" />}>
                    {t(current.completed ? 'deckSteps.restart' : 'deckSteps.continue', { step: t(stepNameKey(current), { n: current.number }) })}
                  </Button>
                ) : (
                  <Button to={`/practice/flashcards?deck=${deckId}`} disabled={rows.length === 0} leftIcon={<Play size={16} aria-hidden="true" />}>{t('deckPreview.practice')}</Button>
                )}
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

          {steps.length > 0 && <StepsCard deckId={deckId} steps={steps} />}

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
