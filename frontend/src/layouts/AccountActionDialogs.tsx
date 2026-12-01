import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { Modal } from '../components/ui/Modal'
import { PricingPlans } from '../features/pricing/PricingPlans'
import { ProfileDialog } from '../features/account/profile/ProfileDialog'
import { useT } from '../i18n/i18nContext'

export type AccountActionDialog = 'plans' | 'profile' | null

export function AccountActionDialogs({
  active,
  onClose,
}: {
  active: AccountActionDialog
  onClose: () => void
}) {
  const { t } = useT()
  const { pathname } = useLocation()
  useEffect(() => {
    if (active === 'profile' && pathname === '/dashboard/profile') onClose()
  }, [active, onClose, pathname])
  return (
    <>
      <Modal
        open={active === 'plans'}
        onClose={onClose}
        title={t('pricing.dialogTitle')}
        size="lg"
        className="pricing-dialog"
      >
        <PricingPlans context="account" />
        <p className="pricing__payment-note" role="note">
          {t('pricing.dialogActionNotice')}
        </p>
      </Modal>
      <ProfileDialog open={active === 'profile' && pathname !== '/dashboard/profile'} onClose={onClose} />
    </>
  )
}
