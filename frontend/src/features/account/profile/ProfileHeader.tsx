import { Camera, Pencil } from 'lucide-react'
import { displayName } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import { useAuth } from '../../auth/authContext'
import { useMyPlan } from '../../plan/usePlan'
import { UserAvatar } from '../../quests/UserAvatar'
import { BannerLevel, WornTitle } from '../../quests/WornTitle'
import { planCopyKeys, planKeyOf } from '../../pricing/plans'

/**
 * Top of the profile overview, on the warm band: the avatar (opens the Edit view), the name the app
 * calls the user by and, when a different nickname is set, the full name under it; then level and plan, and under
 * them the worn title with its medal.
 */
export function ProfileHeader({ onEdit }: { onEdit: () => void }) {
  const { t } = useT()
  const { user } = useAuth()
  const plan = useMyPlan().data
  if (!user) return null
  const shown = displayName(user)
  return (
    <section className="profile-hero" aria-label={t('profile.personalInfo')}>
      <button type="button" className="profile-hero__avatar" aria-label={t('profile.editPhoto')} onClick={onEdit}>
        <UserAvatar name={shown} size={88} />
        <span className="profile-hero__badge" aria-hidden="true">
          <Camera size={16} />
        </span>
      </button>
      <p className="profile-hero__name">{shown}</p>
      {shown !== user.name && <p className="profile-hero__fullname">{user.name}</p>}
      <div className="profile-hero__tags">
        <BannerLevel className="profile-hero__plan" />
        {plan && <p className="profile-hero__plan">{t(planCopyKeys[planKeyOf(plan.tier)].name)}</p>}
      </div>
      <WornTitle className="profile-hero__title" />
    </section>
  )
}

/** Round pencil button that opens the Edit view (dialog header, profile page title bar). */
export function EditProfileButton({ onClick }: { onClick: () => void }) {
  const { t } = useT()
  return (
    <Button variant="ghost" size="sm" iconOnly className="profile-icon-btn" aria-label={t('profile.editProfile')} onClick={onClick}>
      <Pencil size={18} aria-hidden="true" />
    </Button>
  )
}
