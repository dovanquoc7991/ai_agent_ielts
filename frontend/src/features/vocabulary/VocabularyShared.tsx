import type { ReactNode } from 'react'
import { Check, Plus } from 'lucide-react'
import { Link, NavLink } from 'react-router'
import type { WordItem } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n/i18nContext'
import { useDueToday, useVocabSettings } from './hooks'
import { ipaText, meaningLines } from './vocabLogic'
import './vocabulary.css'

/** The two learner sections, shown above both pages. */
export function VocabularyNav() {
  const { t, formatNumber } = useT()
  const due = useDueToday()
  return (
    <nav aria-label={t('vocabulary.nav.label')} className="vocab-nav">
      <NavLink to="/dashboard/vocabulary" end className="vocab-nav__link">
        {t('vocabulary.nav.wordBank')}
      </NavLink>
      <NavLink to="/dashboard/vocabulary/my-words" className="vocab-nav__link">
        {t('vocabulary.nav.myWords')}
      </NavLink>
      <NavLink to="/dashboard/vocabulary/review" className="vocab-nav__link">
        {t('vocabulary.nav.review')}
        {due !== null && due > 0 && (
          <Badge tone="warning" className="vocab-nav__badge">
            <span aria-hidden="true">{formatNumber(due)}</span>
            <span className="visually-hidden">{t('vocabulary.nav.dueCount', { count: due })}</span>
          </Badge>
        )}
      </NavLink>
      <NavLink to="/dashboard/vocabulary/games" className="vocab-nav__link">
        {t('vocabulary.nav.games')}
      </NavLink>
      <NavLink to="/dashboard/vocabulary/progress" className="vocab-nav__link">
        {t('vocabulary.nav.progress')}
      </NavLink>
    </nav>
  )
}

/** Previous / Next with the current page; hidden when there is one page. */
export function Pager({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (page: number) => void }) {
  const { t } = useT()
  if (pageCount <= 1) return null
  return (
    <nav aria-label={t('common.pagination')} className="vocab-pager">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t('common.previous')}
      </Button>
      <span aria-live="polite">{t('common.pageOf', { page, count: pageCount })}</span>
      <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
        {t('common.next')}
      </Button>
    </nav>
  )
}

export function SaveButton({ word, pending, onToggle }: { word: WordItem; pending: boolean; onToggle: (word: WordItem) => void }) {
  const { t } = useT()
  return (
    <Button
      variant={word.saved ? 'secondary' : 'primary'}
      size="sm"
      loading={pending}
      leftIcon={word.saved ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
      onClick={() => onToggle(word)}
    >
      {word.saved ? t('vocabulary.card.saved') : t('vocabulary.card.save')}
      {' '}<span className="visually-hidden">{word.headword}</span>
    </Button>
  )
}

/** Level and band chips of a bank word (text, never colour alone). */
export function LevelBadges({ word }: { word: Pick<WordItem, 'cefr' | 'band_min' | 'band_max'> }) {
  const { t } = useT()
  const band =
    word.band_min === null && word.band_max === null
      ? null
      : word.band_min !== null && word.band_max !== null && word.band_min !== word.band_max
        ? t('vocabulary.word.bandRange', { min: word.band_min, max: word.band_max })
        : t('vocabulary.word.band', { band: word.band_min ?? word.band_max ?? '' })
  return (
    <>
      {word.cefr && <Badge tone="info">{word.cefr}</Badge>}
      {band && <Badge tone="neutral">{band}</Badge>}
    </>
  )
}

/** A bank word in a list: headword, pos, IPA, meanings, topics and the Save toggle. `extra` adds row actions. */
export function WordCard({
  word,
  pending,
  onToggle,
  extra,
}: {
  word: WordItem
  pending: boolean
  onToggle: (word: WordItem) => void
  extra?: ReactNode
}) {
  const { t, locale } = useT()
  const { settings } = useVocabSettings()
  const lines = meaningLines(word, { showVi: settings.show_vi, locale })
  const ipa = ipaText(word, settings.accent)
  return (
    <Card as="li" className="vocab-card">
      <div className="vocab-card__head">
        <h3 className="vocab-card__word">
          <Link to={`/dashboard/vocabulary/words/${word.id}`}>{word.headword}</Link>
        </h3>
        {word.pos && <Badge tone="accent">{word.pos}</Badge>}
        <LevelBadges word={word} />
        {ipa && (
          <span className="vocab-card__ipa" aria-label={t('vocabulary.word.ipa')}>
            {ipa}
          </span>
        )}
      </div>
      {lines.map((l) => (
        <p key={l.lang} lang={l.lang} className={l === lines[0] ? 'vocab-card__meaning' : 'vocab-card__meaning vocab-card__meaning--second'}>
          {l.text}
        </p>
      ))}
      {word.topics.length > 0 && (
        <p className="vocab-card__topics">{word.topics.map((tp) => (locale === 'vi' && tp.name_vi ? tp.name_vi : tp.name_en)).join(' · ')}</p>
      )}
      <div className="vocab-card__actions">
        <SaveButton word={word} pending={pending} onToggle={onToggle} />
        {extra}
      </div>
    </Card>
  )
}
