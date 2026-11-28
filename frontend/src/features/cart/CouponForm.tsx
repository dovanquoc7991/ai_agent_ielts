import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Tag } from 'lucide-react'
import { isApiError, type CartCoupon, type Money } from '../../api'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/fields'
import { formatMoney } from '../../components/ui/money'

export function couponErrorText(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 429) return 'Too many attempts. Try again in a moment.'
    if (err.reason === 'coupon_already_used') return "You've already used this code."
    if (err.reason === 'empty_cart') return 'Add a package to your cart before using a coupon.'
    if (err.status === 422) return "This code isn't valid or has expired."
  }
  return "We couldn't check this code. Try again."
}

export interface CouponFormProps {
  coupon: CartCoupon | null
  discount?: Money | null
  onApply: (code: string) => Promise<void>
  onRemove: () => Promise<void>
  disabled?: boolean
  guest?: boolean
}

export function CouponForm({ coupon, discount, onApply, onRemove, disabled, guest }: CouponFormProps) {
  const [code, setCode] = useState('')
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const [lockedUntil, setLockedUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [announce, setAnnounce] = useState('')
  const inFlight = useRef(false)

  useEffect(() => {
    if (lockedUntil <= Date.now()) return
    const t = window.setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= lockedUntil) window.clearInterval(t)
    }, 500)
    return () => window.clearInterval(t)
  }, [lockedUntil])

  if (guest) {
    return <p className="coupon__guest">Log in at checkout to use a coupon code.</p>
  }

  const locked = lockedUntil > now

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = code.trim().toUpperCase()
    if (!value || inFlight.current || locked) return
    inFlight.current = true
    setApplying(true)
    setError('')
    try {
      await onApply(value)
      setCode('')
      setAnnounce(`Coupon ${value} applied.`)
    } catch (err) {
      const text = couponErrorText(err)
      setError(text)
      setAnnounce(text)
      if (isApiError(err) && err.status === 429) {
        setLockedUntil(Date.now() + (err.retryAfter ?? 10) * 1000)
        setNow(Date.now())
      }
    } finally {
      inFlight.current = false
      setApplying(false)
    }
  }

  const remove = async () => {
    if (inFlight.current) return
    inFlight.current = true
    setApplying(true)
    try {
      await onRemove()
      setAnnounce('Coupon removed.')
    } catch {
      setError("We couldn't remove this coupon. Try again.")
    } finally {
      inFlight.current = false
      setApplying(false)
    }
  }

  const saved = coupon && discount && discount.amount > 0 ? ` You save ${formatMoney(discount.amount, discount.currency)}.` : ''
  const live = announce.endsWith('applied.') && coupon ? `${announce}${saved}` : announce

  return (
    <div className="coupon">
      {coupon ? (
        <div className="coupon__applied">
          <Tag size={16} aria-hidden="true" />
          <span className="mono">{coupon.code}</span>
          <span className="coupon__label">{coupon.label}</span>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove coupon ${coupon.code}`}
            disabled={disabled}
            loading={applying}
            onClick={() => void remove()}
          >
            Remove
          </Button>
        </div>
      ) : (
        <form className="coupon__form" onSubmit={(e) => void submit(e)} noValidate>
          <TextField
            label="Coupon code"
            name="coupon"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={64}
            value={code}
            readOnly={applying}
            aria-busy={applying || undefined}
            error={error || undefined}
            fieldClassName="coupon__field"
            onChange={(e) => {
              setCode(e.target.value)
              if (error) setError('')
            }}
          />
          <Button
            type="submit"
            variant="secondary"
            loading={applying}
            aria-disabled={disabled || locked || code.trim() === '' || undefined}
          >
            Apply
          </Button>
        </form>
      )}
      {error && coupon && (
        <p className="coupon__err" role="alert">
          {error}
        </p>
      )}
      <p className="visually-hidden" role="status" aria-live="polite">
        {live}
      </p>
    </div>
  )
}
