import { Alert } from '../../components/ui/Alert'
import type { PaymentMethod } from '../../api'
import { AlertCircle } from 'lucide-react'
import { TestModeNotice } from '../commerce/TestModeNotice'

export interface PaymentMethodPickerProps {
  methods: PaymentMethod[]
  value: string
  onChange: (id: string) => void
  error?: string
  disabled?: boolean
}

/** Radio cards built only from GET /payment-methods (never hard-coded). */
export function PaymentMethodPicker({ methods, value, onChange, error, disabled }: PaymentMethodPickerProps) {
  const selected = methods.find((m) => m.id === value)
  return (
    <div className="csection">
      <fieldset className="pmethods" disabled={disabled}>
        <legend>Payment method</legend>
        {methods.map((m) => (
          <label key={m.id} className="pmethod">
            <input
              type="radio"
              name="payment_method"
              value={m.id}
              checked={value === m.id}
              aria-describedby={`pm-${m.id}-desc`}
              onChange={() => onChange(m.id)}
            />
            <span className="pmethod__body">
              <span className="pmethod__label">
                {m.label}
                {m.is_test && <TestModeNotice variant="badge" />}
              </span>
              <span className="pmethod__desc" id={`pm-${m.id}-desc`}>
                {m.description}
              </span>
            </span>
          </label>
        ))}
        {error && (
          <p className="field__error" role="alert">
            <AlertCircle size={16} aria-hidden="true" /> <span>{error}</span>
          </p>
        )}
      </fieldset>
      {selected &&
        (selected.is_test ? (
          <Alert tone="warning" role="status" title="Test mode">
            No real payment is taken. Orders paid this way are for testing only.
          </Alert>
        ) : (
          <Alert tone="info" role="status" title={selected.label}>
            After you place the order we show the payment details and your payment reference. Your access activates after
            we confirm your payment.
          </Alert>
        ))}
    </div>
  )
}
