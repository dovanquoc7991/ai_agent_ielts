import { Award, BookOpen, Flame, Gamepad2, Headphones, Medal, Repeat2, Target, Trophy, type LucideIcon } from 'lucide-react'
import type { VocabBadge, VocabQuest } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useAchievements } from './hooks'
import { asBadgeKey, asQuestKey, progressPct, type BadgeKey } from './vocabLogic'
import { VocabHero, VocabularyNav } from './VocabularyShared'
import './vocabulary.css'

const BADGE_ICON: Record<BadgeKey, LucideIcon> = {
  first_review: Repeat2,
  words_50: BookOpen,
  reviews_500: Medal,
  goal_7_days: Flame,
  first_game: Gamepad2,
  games_10: Trophy,
  first_lab: Headphones,
  lab_100_correct: Target,
}

function QuestRow({ quest }: { quest: VocabQuest }) {
  const { t, formatNumber } = useT()
  const key = asQuestKey(quest.key)
  const name = key ? t(`vocabulary.achievements.quest.${key}.name`) : t('vocabulary.achievements.quest.other')
  return (
    <Card as="li" className="vocab-card vocab-quest" data-hue="teal" data-done={quest.completed || undefined}>
      <div className="vocab-card__head">
        <h3 className="vocab-card__word">{name}</h3>
        <Badge tone={quest.completed ? 'success' : 'info'}>{t('vocabulary.achievements.questXp', { xp: formatNumber(quest.xp) })}</Badge>
      </div>
      {key && <p className="vocab-card__note">{t(`vocabulary.achievements.quest.${key}.text`)}</p>}
      <progress className="vocab-review__progress" value={Math.min(quest.progress, quest.target)} max={Math.max(1, quest.target)} aria-label={name} />
      <p className="vocab-card__note">
        {quest.completed
          ? t('vocabulary.achievements.questDoneState')
          : t('vocabulary.achievements.progressOf', { progress: formatNumber(quest.progress), target: formatNumber(quest.target) })}
      </p>
    </Card>
  )
}

function BadgeCard({ badge }: { badge: VocabBadge }) {
  const { t, formatNumber, formatDate } = useT()
  const key = asBadgeKey(badge.key)
  const Icon = key ? BADGE_ICON[key] : Award
  const name = key ? t(`vocabulary.achievements.badge.${key}.name`) : t('vocabulary.achievements.badge.other')
  return (
    <Card as="li" className="vocab-card vocab-badge" data-hue={badge.earned ? 'amber' : undefined} data-earned={badge.earned || undefined}>
      <div className="vocab-card__head">
        <span className="vocab-history__art" aria-hidden="true">
          <Icon size={28} />
        </span>
        <h3 className="vocab-card__word">{name}</h3>
        <Badge tone={badge.earned ? 'success' : 'neutral'}>{t(badge.earned ? 'vocabulary.achievements.earned' : 'vocabulary.achievements.inProgress')}</Badge>
      </div>
      {key && <p className="vocab-card__note">{t(`vocabulary.achievements.badge.${key}.text`)}</p>}
      {badge.earned ? (
        badge.awarded_at && (
          <p className="vocab-card__note">{t('vocabulary.achievements.awarded', { date: formatDate(badge.awarded_at, { day: 'numeric', month: 'short', year: 'numeric' }) })}</p>
        )
      ) : (
        <>
          <progress className="vocab-review__progress" value={Math.min(badge.progress, badge.target)} max={Math.max(1, badge.target)} aria-label={name} />
          <p className="vocab-card__note">
            {t('vocabulary.achievements.progressOf', { progress: formatNumber(badge.progress), target: formatNumber(badge.target) })} ({formatNumber(progressPct(badge.progress, badge.target) / 100, { style: 'percent' })})
          </p>
        </>
      )}
    </Card>
  )
}

/** `/dashboard/vocabulary/achievements`: today's quests and the badges (GAM-24). Nothing is ever taken away. */
export default function AchievementsPage() {
  const { t, formatNumber } = useT()
  const query = useAchievements()
  const data = query.data
  const earned = data?.badges.filter((b) => b.earned).length ?? 0
  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.achievements.title')} noindex canonicalPath={false} />
      <VocabHero title={t('vocabulary.achievements.title')} lead={t('vocabulary.achievements.description')} emoji="trophy" hue="amber" />
      <VocabularyNav />
      {query.isPending ? (
        <Skeleton variant="card" height={160} />
      ) : query.isError || !data ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : (
        <>
          <section className="vocab-section" aria-labelledby="ach-quests-h">
            <h2 id="ach-quests-h" className="vocab-section__title">
              {t('vocabulary.achievements.quests')}
            </h2>
            {data.quests.items.length === 0 ? (
              <EmptyState className="vocab-empty" size="sm" headingLevel={3} icon={<Emoji name="bullseye" size={48} />} title={t('vocabulary.achievements.noQuests')} />
            ) : (
              <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.achievements.quests')}>
                {data.quests.items.map((q) => (
                  <QuestRow key={q.key} quest={q} />
                ))}
              </ul>
            )}
          </section>
          <section className="vocab-section" aria-labelledby="ach-badges-h">
            <h2 id="ach-badges-h" className="vocab-section__title">
              {t('vocabulary.achievements.badges')}
            </h2>
            <p className="vocab-card__note">{t('vocabulary.achievements.badgeCount', { earned: formatNumber(earned), total: formatNumber(data.badges.length) })}</p>
            <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.achievements.badges')}>
              {data.badges.map((b) => (
                <BadgeCard key={b.key} badge={b} />
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
