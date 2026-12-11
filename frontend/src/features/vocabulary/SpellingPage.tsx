import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { queryKeys, SPELL_CATEGORIES, SPELL_ITEM_COUNTS, SPELL_LEVELS, startSpelling, VOCAB_ACCENTS, type SpellCategory, type StartSpellBody, type VocabAccent } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { RadioGroup, Select } from '../../components/ui/fields'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useGamification, useSpellHistory, useSpellWeakSpots, useVocabSettings } from './hooks'
import { confusionText, prefillFromQuery, SPELL_PAGE, SPELL_THEME, spellFailure, type SpellFailure } from './spellLogic'
import { Pager, VocabHero, VocabularyNav } from './VocabularyShared'
import './vocabulary.css'

/** `/dashboard/vocabulary/spelling`: choose a category, level, accent and length; weak spots and recent sessions. */
export default function SpellingPage() {
  const { t } = useT()
  const starter = useSpellStarter()
  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.spelling.title')} noindex canonicalPath={false} />
      <VocabHero title={t('vocabulary.spelling.title')} lead={t('vocabulary.spelling.description')} emoji="headphone" hue="sky" />
      <VocabularyNav />
      <Adaptive starter={starter} />
      <StartSession starter={starter} />
      <WeakSpots starter={starter} />
      <History />
    </div>
  )
}

/** Starts a session (hub form and the adaptive card share it) and opens it; keeps the refusal for the screen. */
function useSpellStarter() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [failure, setFailure] = useState<SpellFailure | null>(null)
  const mutation = useMutation({
    mutationFn: (body: StartSpellBody) => startSpelling(body),
    onSuccess: (session) => {
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
      navigate(`${SPELL_PAGE}/${session.id}`)
    },
    onError: (error) => {
      setFailure(spellFailure(error))
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.gamification })
    },
  })
  return {
    failure,
    pending: mutation.isPending,
    start: (body: StartSpellBody) => {
      setFailure(null)
      mutation.mutate(body)
    },
  }
}
type Starter = ReturnType<typeof useSpellStarter>

/** SPL-31: practise the sounds the learner mixes up, from `suggested` of the weak-spots response. */
function Adaptive({ starter }: { starter: Starter }) {
  const { t, formatNumber } = useT()
  const weak = useSpellWeakSpots()
  const gamification = useGamification()
  const out = gamification.data?.lab?.remaining === 0
  const suggested = weak.data?.suggested
  if (weak.isPending || weak.isError || !suggested) return null
  const adaptive = suggested.adaptive && suggested.category === 'WEAK_SPOTS'
  return (
    <Card as="section" padding="md" className="vocab-section vocab-adaptive" data-hue="amber" aria-labelledby="spell-adaptive-h">
      <div className="vocab-card__head">
        <span className="vocab-history__art" aria-hidden="true">
          <Emoji name={SPELL_THEME.WEAK_SPOTS.emoji} size={36} />
        </span>
        <h2 id="spell-adaptive-h" className="vocab-section__title">
          {t('vocabulary.spelling.adaptive.title')}
        </h2>
      </div>
      {adaptive ? (
        <>
          <p className="vocab-card__note">
            {t('vocabulary.spelling.adaptive.text', { count: formatNumber(weak.data?.pairs.length ?? 0), items: formatNumber(suggested.item_count), level: formatNumber(suggested.level) })}
          </p>
          <div className="vocab-card__actions">
            <Button
              variant="accent"
              size="lg"
              loading={starter.pending}
              disabled={out}
              onClick={() => starter.start({ category: suggested.category, level: suggested.level, accent: suggested.accent, item_count: suggested.item_count })}
            >
              {t('vocabulary.spelling.adaptive.start')}
            </Button>
          </div>
          {starter.failure && <Alert tone="error">{t('vocabulary.spelling.setup.failed')}</Alert>}
        </>
      ) : (
        <p className="vocab-card__note">{t('vocabulary.spelling.adaptive.empty')}</p>
      )}
    </Card>
  )
}

function StartSession({ starter }: { starter: Starter }) {
  const { t, formatNumber } = useT()
  const [params] = useSearchParams()
  const prefill = prefillFromQuery(params)
  const gamification = useGamification()
  const weak = useSpellWeakSpots()
  const { settings } = useVocabSettings()
  const [category, setCategory] = useState<SpellCategory>(prefill?.category ?? 'ALPHABET')
  const [levelPick, setLevelPick] = useState<Record<string, number>>(prefill?.level ? { [prefill.category]: prefill.level } : {})
  const [accentPick, setAccentPick] = useState<VocabAccent | null>(null)
  const [count, setCount] = useState<number>(10)

  // The learner's tracked level of the category is the starting point until they choose one.
  const tracked = weak.data?.levels.find((l) => l.category === category)?.level
  const level = levelPick[category] ?? tracked ?? 1
  const accent = accentPick ?? settings.accent
  const lab = gamification.data?.lab
  const out = lab?.remaining === 0

  const failure = starter.failure
  const submit = (e: FormEvent) => {
    e.preventDefault()
    starter.start({ category, level, accent, item_count: count })
  }
  const limit = failure?.kind === 'daily_limit' ? failure : out ? { kind: 'daily_limit' as const, limit: lab?.lab_sessions_per_day ?? null } : null

  return (
    <Card as="section" padding="md" className="vocab-section" aria-labelledby="spell-setup-h">
      <div className="vocab-head__row">
        <h2 id="spell-setup-h" className="vocab-section__title">
          {t('vocabulary.spelling.setup.title')}
        </h2>
        {lab && (
          <Badge tone={out ? 'warning' : 'info'}>
            <span role="status">
              {lab.remaining === null || lab.lab_sessions_per_day === null
                ? t('vocabulary.spelling.quota.unlimited')
                : t('vocabulary.spelling.quota.left', { remaining: formatNumber(lab.remaining), limit: formatNumber(lab.lab_sessions_per_day) })}
            </span>
          </Badge>
        )}
      </div>

      {limit && (
        <Alert tone="info" title={t('vocabulary.spelling.dailyLimit.title')}>
          <p>{t('vocabulary.spelling.dailyLimit.text', { limit: formatNumber(limit.limit ?? lab?.lab_sessions_per_day ?? 0) })}</p>
          <div className="vocab-card__actions">
            <Button size="sm" to="/pricing">
              {t('vocabulary.spelling.dailyLimit.pricing')}
            </Button>
            <Button size="sm" variant="secondary" to="/dashboard/vocabulary/review">
              {t('vocabulary.spelling.dailyLimit.review')}
            </Button>
          </div>
        </Alert>
      )}
      {failure?.kind === 'not_available' && (
        <Alert tone="info" title={t('vocabulary.spelling.notAvailable.title')}>
          <p>{t('vocabulary.spelling.notAvailable.text')}</p>
        </Alert>
      )}
      {failure?.kind === 'other' && <Alert tone="error">{t('vocabulary.spelling.setup.failed')}</Alert>}

      <form className="vocab-form" onSubmit={submit} noValidate>
        <RadioGroup
          legend={t('vocabulary.spelling.setup.category')}
          name="category"
          variant="cards"
          value={category}
          hint={t(`vocabulary.spelling.category.${category}.text`)}
          onChange={(v) => setCategory(v as SpellCategory)}
          className="vocab-games-picker"
          options={SPELL_CATEGORIES.map((c) => ({
            value: c,
            label: t(`vocabulary.spelling.category.${c}.name`),
            icon: <Emoji name={SPELL_THEME[c].emoji} size={40} />,
          }))}
        />
        <RadioGroup
          legend={t('vocabulary.spelling.setup.level')}
          name="level"
          variant="pills"
          value={String(level)}
          hint={t(`vocabulary.spelling.levelText.l${level as (typeof SPELL_LEVELS)[number]}`)}
          onChange={(v) => setLevelPick((p) => ({ ...p, [category]: Number(v) }))}
          options={SPELL_LEVELS.map((l) => ({ value: String(l), label: t('vocabulary.spelling.setup.levelValue', { level: l }) }))}
        />
        <div className="vocab-grid2">
          <Select
            label={t('vocabulary.spelling.setup.accent')}
            hint={t('vocabulary.spelling.setup.accentHint')}
            value={accent}
            onChange={(e) => setAccentPick(e.target.value as VocabAccent)}
            options={VOCAB_ACCENTS.map((a) => ({ value: a, label: t(`vocabulary.settings.accents.${a}`) }))}
          />
          <Select
            label={t('vocabulary.spelling.setup.count')}
            value={String(count)}
            onChange={(e) => setCount(Number(e.target.value))}
            options={SPELL_ITEM_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
          />
        </div>
        <p className="vocab-card__note">{t('vocabulary.spelling.setup.soundNote')}</p>
        <div className="vocab-card__actions vocab-dock vocab-dock--flat">
          <Button type="submit" variant="accent" size="lg" className="vocab-cta" loading={starter.pending} disabled={out}>
            {starter.pending ? t('vocabulary.spelling.setup.starting') : t('vocabulary.spelling.setup.start')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function WeakSpots({ starter }: { starter: Starter }) {
  const { t, formatNumber } = useT()
  const query = useSpellWeakSpots()
  const pairs = query.data?.pairs ?? []
  const suggested = query.data?.suggested
  return (
    <section className="vocab-section" aria-labelledby="spell-weak-h">
      <h2 id="spell-weak-h" className="vocab-section__title">
        {t('vocabulary.spelling.weak.title')}
      </h2>
      {query.isPending ? (
        <Skeleton variant="card" height={80} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : pairs.length === 0 ? (
        <p className="vocab-card__note">{t('vocabulary.spelling.weak.empty')}</p>
      ) : (
        <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.spelling.weak.title')}>
          {pairs.map((p, i) => (
            <Card as="li" key={i} className="vocab-card" data-hue="sky">
              <p className="vocab-card__word">{confusionText(t, p)}</p>
              <p className="vocab-card__note">{t('vocabulary.spelling.weak.count', { count: formatNumber(p.count) })}</p>
            </Card>
          ))}
        </ul>
      )}
      {suggested?.adaptive && (
        <div className="vocab-card__actions">
          <Button
            variant="secondary"
            loading={starter.pending}
            onClick={() => starter.start({ category: suggested.category, level: suggested.level, accent: suggested.accent, item_count: suggested.item_count })}
          >
            {t('vocabulary.spelling.weak.practise')}
          </Button>
        </div>
      )}
    </section>
  )
}

function History() {
  const { t, formatNumber, formatDate } = useT()
  const [page, setPage] = useState(1)
  const query = useSpellHistory(page)
  const rows = query.data?.data ?? []
  const lastPage = query.data?.meta.last_page ?? 1
  return (
    <section className="vocab-section" aria-labelledby="spell-history-h">
      <h2 id="spell-history-h" className="vocab-section__title">
        {t('vocabulary.spelling.history.title')}
      </h2>
      {query.isPending ? (
        <Skeleton variant="card" height={80} />
      ) : query.isError ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : rows.length === 0 ? (
        <EmptyState className="vocab-empty" size="sm" headingLevel={3} icon={<Emoji name="headphone" size={48} />} title={t('vocabulary.spelling.history.empty')} />
      ) : (
        <>
          <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.spelling.history.title')}>
            {rows.map((s) => (
              <Card as="li" key={s.id} className="vocab-card vocab-history" data-hue={SPELL_THEME[s.category].hue}>
                <div className="vocab-card__head">
                  <span className="vocab-history__art" aria-hidden="true">
                    <Emoji name={SPELL_THEME[s.category].emoji} size={28} />
                  </span>
                  <h3 className="vocab-card__word">
                    {t('vocabulary.spelling.history.item', { category: t(`vocabulary.spelling.category.${s.category}.name`), level: formatNumber(s.level) })}
                  </h3>
                  <Badge tone={s.status === 'SUBMITTED' ? 'success' : s.status === 'ACTIVE' ? 'info' : 'neutral'}>
                    {t(`vocabulary.spelling.history.status.${s.status}`)}
                  </Badge>
                </div>
                <p className="vocab-card__note">
                  {formatDate(s.started_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {s.correct_count !== null &&
                    ` · ${t('vocabulary.spelling.history.correct', { correct: formatNumber(s.correct_count), total: formatNumber(s.item_count) })}`}
                </p>
                {s.status !== 'EXPIRED' && (
                  <div className="vocab-card__actions">
                    <Link to={`${SPELL_PAGE}/${s.id}`}>
                      {t(s.status === 'ACTIVE' ? 'vocabulary.spelling.history.resume' : 'vocabulary.spelling.history.results')}
                      <span className="visually-hidden"> {t(`vocabulary.spelling.category.${s.category}.name`)}</span>
                    </Link>
                  </div>
                )}
              </Card>
            ))}
          </ul>
          <Pager page={page} pageCount={lastPage} onChange={setPage} />
        </>
      )}
    </section>
  )
}
