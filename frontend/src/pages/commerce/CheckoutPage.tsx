import { Link } from 'react-router'
import { PageTransition } from '../../components/motion/PageTransition'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Seo } from '../../seo'

export default function CheckoutPage() {
  return (
    <PageTransition>
      <Seo title="Checkout unavailable" noindex canonicalPath={false} />
      <div className="page stack">
        <h1>Checkout unavailable</h1>
        <Alert tone="info">
          Package checkout has been retired. Subscription billing is not available yet.{' '}
          <Link to="/packages">Browse plans</Link>
        </Alert>
        <Button to="/packages" variant="secondary">
          Browse plans
        </Button>
      </div>
    </PageTransition>
  )
}
