import type { Money, OrderDetail, OrderPayment } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { CopyButton } from '../../components/ui/CopyButton'
import { formatMoney } from '../../components/ui/money'

/** "132.30": the amount without symbol or grouping, for the clipboard. */
export function plainAmount(m: Money): string {
  const fmt = new Intl.NumberFormat('en', { style: 'currency', currency: m.currency })
  const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2
  return (m.amount / 10 ** digits).toFixed(digits)
}

export interface PaymentInstructionsProps {
  order: Pick<OrderDetail, 'number' | 'total'>
  payment: OrderPayment
  contactEmail?: string
}

/**
 * How to pay a manual (bank transfer) order. Every string from the server (instruction text,
 * field labels and values) is rendered as a React text node: never HTML, never
 * dangerouslySetInnerHTML. Nothing here is hard-coded bank data.
 */
export function PaymentInstructions({ order, payment, contactEmail }: PaymentInstructionsProps) {
  const reference = payment.reference ?? order.number
  const text = payment.instructions?.text?.trim() || ''
  const fields = (payment.instructions?.fields ?? []).filter((f) => f.label && f.value)
  const configured = text !== '' || fields.length > 0
  const detailsCopy = [...fields.map((f) => `${f.label}: ${f.value}`), text].filter(Boolean).join('\n')
  const amount = formatMoney(order.total.amount, order.total.currency)

  return (
    <section className="pay" aria-labelledby="pay-heading">
      <h2 id="pay-heading">How to pay</h2>
      <dl className="pay__rows">
        <div className="pay__row">
          <dt>Amount to transfer</dt>
          <dd>
            <span className="num">{amount}</span>
            <CopyButton value={plainAmount(order.total)} label="Copy amount" />
          </dd>
        </div>
        <div className="pay__row">
          <dt>Payment reference</dt>
          <dd>
            <span className="mono">{reference}</span>
            <CopyButton value={reference} label="Copy payment reference" />
          </dd>
          <p className="pay__hint">Include this reference in your transfer so we can match it to your order.</p>
        </div>
      </dl>
      {configured ? (
        <div className="pay__box">
          <div className="pay__box-head">
            <h3>Bank details</h3>
            <CopyButton value={detailsCopy} label="Copy bank details" />
          </div>
          {fields.length > 0 && (
            <dl className="pay__fields">
              {fields.map((f, i) => (
                <div key={`${f.label}-${i}`}>
                  <dt>{f.label}</dt>
                  <dd>
                    {f.value}
                    <CopyButton value={f.value} label={`Copy ${f.label}`} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {text && <p className="pay__text">{text}</p>}
        </div>
      ) : (
        <Alert
          tone="warning"
          title="Bank details not available yet"
          action={
            <div className="oactions">
              <Button variant="secondary" to="/contact">
                Contact us
              </Button>
              {contactEmail && <a href={`mailto:${contactEmail}`}>{contactEmail}</a>}
            </div>
          }
        >
          Contact us with your order number {order.number} and we&apos;ll send you the payment details.
        </Alert>
      )}
      <div>
        <h3>What happens next</h3>
        <ol className="pay__steps">
          <li>Make the transfer using the details above.</li>
          <li>We confirm your payment.</li>
          <li>Your access activates and appears under My packages.</li>
        </ol>
      </div>
    </section>
  )
}
