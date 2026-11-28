import { useParams } from 'react-router'
import { OrderView } from '../../features/orders/OrderView'
import { Seo } from '../../seo'
import '../pages.css'
import '../../features/account/account.css'
import '../../features/commerce/commerce.css'

export default function OrderDetailPage() {
  const { orderId = '' } = useParams()
  return (
    <div className="stack">
      <Seo title="Order" noindex canonicalPath={false} />
      <OrderView orderId={orderId} variant="detail" />
    </div>
  )
}
