import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { ProfileDialog } from '../features/account/profile/ProfileDialog'
import { UsageDialog } from '../features/plan/UsageDialog'

/** Account dialogs opened from the user menus. The plans used to be a dialog; they are now the pricing page. */
export type AccountActionDialog = 'profile' | 'usage' | null

export function AccountActionDialogs({
  active,
  onClose,
  onShowUsage,
}: {
  active: AccountActionDialog
  onClose: () => void
  onShowUsage: () => void
}) {
  const { pathname } = useLocation()
  useEffect(() => {
    if (active === 'profile' && pathname === '/dashboard/profile') onClose()
  }, [active, onClose, pathname])
  return (
    <>
      <ProfileDialog
        open={active === 'profile' && pathname !== '/dashboard/profile'}
        onClose={onClose}
        onShowUsage={onShowUsage}
      />
      <UsageDialog open={active === 'usage'} onClose={onClose} />
    </>
  )
}
