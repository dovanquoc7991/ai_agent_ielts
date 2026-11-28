import { Outlet } from 'react-router'
import { Footer } from './Footer'
import { Header } from './Header'

export function PublicLayout() {
  return (
    <>
      <Header />
      <main id="main" tabIndex={-1} className="page-main">
        <Outlet />
      </main>
      <Footer />
    </>
  )
}
