import { useAuth } from '../auth/authContext'
import type { AvatarProps } from '../../components/ui/Avatar'
import { AuraAvatar } from './AuraAvatar'
import { useLevel } from './hooks'

/** The signed-in user's own avatar, with their aura when they have one and want it shown. */
export function UserAvatar({ name, size, className }: Pick<AvatarProps, 'size' | 'className'> & { name?: string }) {
  const { user } = useAuth()
  const level = useLevel().data
  if (!user) return null
  return (
    <AuraAvatar
      tier={level?.show_aura ? level.aura_tier : 0}
      name={name ?? user.name}
      emoji={user.avatar_emoji}
      avatarId={user.avatar_id}
      imageUrl={user.avatar_image_url}
      size={size}
      className={className}
    />
  )
}
