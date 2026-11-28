import type { OrderItem } from '../../api'
import { formatMoney } from '../../components/ui/money'
import { formatDuration } from '../../components/ui/packageFormat'

const TYPE_LABEL: Record<string, string> = {
  TEST_QUANTITY: 'Quantity',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  HYBRID: 'Hybrid',
}

const money = (m: { amount: number; currency: string }) => formatMoney(m.amount, m.currency)

function detail(item: OrderItem): string {
  const tests = item.unlimited_tests ? 'Unlimited tests' : item.tests_total != null ? `${item.tests_total} tests` : ''
  const validity = item.validity ? `valid ${formatDuration(item.validity.value, item.validity.unit)}` : 'No expiry'
  return [tests, validity].filter(Boolean).join(' - ')
}

function Unit({ item }: { item: OrderItem }) {
  return (
    <>
      <span className="num">{money(item.unit_price)}</span>
      {item.original_unit_price && (
        <>
          {' '}
          <s className="muted">
            <span className="visually-hidden">Original price </span>
            {money(item.original_unit_price)}
          </s>
        </>
      )}
    </>
  )
}

/** Price-snapshot items: table from 640px, cards below. */
export function OrderItems({ items }: { items: OrderItem[] }) {
  return (
    <>
      <table className="otable oitems-wide">
        <caption className="visually-hidden">Items in this order</caption>
        <thead>
          <tr>
            <th scope="col">Package</th>
            <th scope="col">Quantity</th>
            <th scope="col" className="num">
              Unit price
            </th>
            <th scope="col" className="num">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={`${it.package_name}-${i}`}>
              <td>
                <strong>{it.package_name}</strong>
                <p className="muted">
                  {TYPE_LABEL[it.package_type] ?? it.package_type} - {detail(it)}
                </p>
              </td>
              <td>{it.quantity}</td>
              <td className="num">
                <Unit item={it} />
              </td>
              <td className="num">{money(it.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="ocards oitems-narrow" aria-label="Items in this order">
        {items.map((it, i) => (
          <li key={`${it.package_name}-${i}`}>
            <strong>{it.package_name}</strong>
            <dl>
              <div>
                <dt>Quantity</dt>
                <dd>{it.quantity}</dd>
              </div>
              <div>
                <dt>Unit price</dt>
                <dd>
                  <Unit item={it} />
                </dd>
              </div>
              <div>
                <dt>Total</dt>
                <dd className="num">{money(it.line_total)}</dd>
              </div>
            </dl>
            <p className="muted">{detail(it)}</p>
          </li>
        ))}
      </ul>
      <p className="muted">These are the prices you paid at the time of purchase. Later price changes don&apos;t affect this order.</p>
    </>
  )
}
