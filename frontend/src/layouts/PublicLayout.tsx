import { Outlet } from 'react-router'
import { VerifyEmailBanner } from '../features/auth/VerifyEmailBanner'
import { Footer } from './Footer'
import { Header } from './Header'

export function PublicLayout() {
  return (
    <>
      <Header />
      <VerifyEmailBanner />
      <main id="main" tabIndex={-1} className="page-main">
        <Outlet />
      </main>
      <Footer />
    </>
  )
}
