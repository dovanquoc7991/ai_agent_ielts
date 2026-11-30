import { Outlet } from 'react-router'
import { VerifyEmailBanner } from '../features/auth/VerifyEmailBanner'
import { Footer } from './Footer'
import { Header } from './Header'
import { InfoBar } from './InfoBar'
import { ZaloButton } from './ZaloButton'

export function PublicLayout() {
  return (
    <>
      <InfoBar />
      <Header />
      <VerifyEmailBanner />
      <main id="main" tabIndex={-1} className="page-main">
        <Outlet />
      </main>
      <Footer />
      <ZaloButton />
    </>
  )
}
