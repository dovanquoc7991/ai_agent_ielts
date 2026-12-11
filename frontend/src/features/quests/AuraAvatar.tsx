import type { CSSProperties } from 'react'
import { Avatar, type AvatarProps } from '../../components/ui/Avatar'
import './aura.css'

/** Above this size the aura also gets its far veil and the light sheen. */
const COMPACT_MAX = 40

/**
 * An avatar with the level aura around it: tier 0 is the plain avatar, 1 to 5 are bronze, silver, gold, violet and
 * rainbow. The layers are decoration only and never change the layout.
 */
export function AuraAvatar({ tier, ...avatar }: AvatarProps & { tier: number }) {
  const size = avatar.size ?? 32
  if (tier < 1) return <Avatar {...avatar} />
  const compact = size <= COMPACT_MAX
  return (
    <span className="aura" data-tier={Math.min(tier, 5)} data-compact={compact || undefined} style={{ '--aura-size': `${size}px` } as CSSProperties}>
      <span className="aura__glow" aria-hidden="true">
        {!compact && tier >= 3 && <span className="aura__veil" />}
        <span className="aura__halo" />
        <span className="aura__ring" />
        {!compact && tier >= 2 && <span className="aura__sheen" />}
      </span>
      <Avatar {...avatar} />
    </span>
  )
}
