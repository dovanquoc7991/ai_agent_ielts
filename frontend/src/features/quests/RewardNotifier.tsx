import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getGamificationOverview, getLevel, onWriteSucceeded, queryKeys, type GameBadge, type GamificationOverview } from '../../api'
import { useToastOptional } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { useHasLevel } from './hooks'
import { Medal } from './Medal'
import { asFamily, asTierKey, TIER_NAMES, type Tier } from './medals'
import { asMilestoneKey, asQuestKey, milestoneEmblem, milestoneTier } from './questKeys'
import { readRewardPopups } from './rewardPrefs'
import { rewardsBetween, type Rewards } from './rewards'
import './quests.css'

/** Writes that come in a burst are checked once. */
export const REWARD_DELAY_MS = 600
const XP_MS = 4000
const MEDAL_MS = 9000
/** Saving a preference or signing in earns nothing. */
const NO_REWARD = /^\/api\/v1\/(auth|gamification|me|admin)\b/
/** Nothing pops up over a running test; the rewards show at the next write after it. */
const EXAM_PLAYER = /^\/exam\//

/** Pop-ups for XP, level, quests and medals, whichever page the activity ran on. */
export function RewardNotifier() {
  const enabled = useHasLevel()
  const { user } = useAuth()
  // Keyed by account so one learner's snapshot never compares with another's.
  return enabled && user ? <Watch key={user.id} /> : null
}

function Watch() {
  const client = useQueryClient()
  const announce = useAnnounce()
  const announceRef = useRef(announce)
  useEffect(() => {
    announceRef.current = announce
  })

  useEffect(() => {
    let alive = true
    let timer: number | undefined
    let last: GamificationOverview | null = null
    const read = () =>
      client.fetchQuery({ queryKey: queryKeys.gamification.overview, queryFn: ({ signal }) => getGamificationOverview(signal), staleTime: 0 })
    // The pop-ups are a nicety: a failed read is skipped and the next write tries again.
    const skip = () => undefined
    let chain: Promise<unknown> = read().then((data) => {
      last = data
    }, skip)

    const check = async () => {
      if (!alive || EXAM_PLAYER.test(window.location.pathname)) return
      // Every reward pays XP, so the small level request tells whether there is anything to read.
      const level = await getLevel()
      if (last && level.xp_total <= last.xp_total) return
      const now = await read()
      if (!alive) return
      client.setQueryData(queryKeys.gamification.level, now)
      // Medals, quests and levels are also listed in the bell (plain XP is not).
      const won = last ? rewardsBetween(last, now) : null
      if (won && (won.level !== null || won.quests.length > 0 || won.badges.length > 0)) void client.invalidateQueries({ queryKey: queryKeys.notifications })
      // The snapshot moves on either way, so switching pop-ups back on never replays old rewards.
      if (won && readRewardPopups()) announceRef.current(won, now.xp_total)
      last = now
    }

    const stop = onWriteSucceeded((path) => {
      if (NO_REWARD.test(path)) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        chain = chain.then(check).catch(skip)
      }, REWARD_DELAY_MS)
    })
    return () => {
      alive = false
      window.clearTimeout(timer)
      stop()
    }
  }, [client])

  return null
}

function useAnnounce() {
  const toast = useToastOptional()
  const { t, formatNumber } = useT()
  const lastXp = useRef('')

  const medal = (badge: GameBadge) => {
    const family = asFamily(badge.family)
    const title = asTierKey(badge.key)
    if (family && title) {
      const tier = (badge.tier ?? 1) as Tier
      const name = t('quests.medalName', { family: t(`quests.family.${family}`), tier: t(`quests.medalTier.${TIER_NAMES[tier - 1]}`) })
      toast.success(`${name}. ${t('quests.yourTitle', { title: t(`quests.medalTitle.${title}`) })}`, {
        title: t('quests.notify.medal'),
        icon: <Medal family={family} tier={tier} className="reward-medal" />,
        duration: MEDAL_MS,
      })
      return
    }
    const key = asMilestoneKey(badge.key)
    toast.success(key ? t(`quests.badge.${key}`) : t('quests.otherBadge'), {
      title: t('quests.notify.achievement'),
      icon: <Medal family={milestoneEmblem(badge.key)} tier={milestoneTier(badge.key)} milestone className="reward-medal" />,
      duration: MEDAL_MS,
    })
  }

  return ({ xp, level, quests, badges }: Rewards, total: number) => {
    if (xp > 0) {
      // Only the latest XP notice stays, so card-by-card practice does not stack them.
      toast.dismiss(lastXp.current)
      lastXp.current = toast.success(t('quests.notify.xp', { xp: formatNumber(xp) }), { id: `xp-${total}`, duration: XP_MS })
    }
    if (level !== null) toast.success(t('quests.notify.level', { level: formatNumber(level) }), { duration: MEDAL_MS })
    for (const q of quests) {
      const key = asQuestKey(q.key)
      toast.success(t('quests.toast', { quest: key ? t(`quests.quest.${key}`) : t('quests.otherQuest'), xp: formatNumber(q.xp) }))
    }
    badges.forEach(medal)
  }
}
