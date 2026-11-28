import { useParams } from 'react-router'
import { PageTransition } from '../../components/motion/PageTransition'
import { OrderView } from '../../features/orders/OrderView'
import { Seo } from '../../seo'
import '../../features/account/account.css'
import '../../features/commerce/commerce.css'

export default function OrderConfirmationPage() {
  const { orderId = '' } = useParams()
  return (
    <PageTransition>
      <Seo title="Order placed" noindex canonicalPath={false} />
      <div className="cpage">
        <OrderView orderId={orderId} variant="confirmation" />
      </div>
    </PageTransition>
  )
}
