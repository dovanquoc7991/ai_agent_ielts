import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { AlertCircle, Check, Eye, EyeOff, Search, X } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { cx } from './cx'
import './fields.css'

/* ---------- FormField wrapper ---------- */

export interface FieldAria {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
  required?: boolean
}

export interface FormFieldProps {
  label: string
  hint?: string
  error?: string
  required?: boolean
  id?: string
  leftIcon?: ReactNode
  rightSlot?: ReactNode
  valid?: boolean
  className?: string
  /** Extra content under the control (counter etc.). */
  footer?: ReactNode
  children: (aria: FieldAria) => ReactNode
}

export function FormField({
  label,
  hint,
  error,
  required,
  id,
  leftIcon,
  rightSlot,
  valid,
  className,
  footer,
  children,
}: FormFieldProps) {
  const { t } = useT()
  const auto = useId()
  const fieldId = id ?? `f${auto}`
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <div className={cx('field', error && 'has-error', className)}>
      <label className="field__label" htmlFor={fieldId}>
        {label}
        {required && <span className="field__req"> {t('common.required')}</span>}
      </label>
      <div className={cx('field__control', !!leftIcon && 'has-left', !!(rightSlot || valid) && 'has-right')}>
        {leftIcon && (
          <span className="field__icon" aria-hidden="true">
            {leftIcon}
          </span>
        )}
        {children({
          id: fieldId,
          'aria-describedby': describedBy,
          'aria-invalid': error ? true : undefined,
          required,
        })}
        {valid && !error && !rightSlot && (
          <span className="field__valid" aria-hidden="true">
            <Check size={18} />
          </span>
        )}
        {rightSlot && <span className="field__right">{rightSlot}</span>}
      </div>
      {footer}
      {hint && (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field__error" id={errorId}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

type SharedFieldProps = Pick<
  FormFieldProps,
  'label' | 'hint' | 'error' | 'required' | 'leftIcon' | 'rightSlot' | 'valid'
>

/* ---------- TextField ---------- */

export interface TextFieldProps
  extends SharedFieldProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, 'required'> {
  fieldClassName?: string
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, required, leftIcon, rightSlot, valid, id, className, fieldClassName, type = 'text', ...rest },
  ref,
) {
  const inputMode =
    rest.inputMode ??
    (type === 'email' ? 'email' : type === 'tel' ? 'tel' : type === 'url' ? 'url' : type === 'number' ? 'decimal' : undefined)
  return (
    <FormField
      {...{ label, hint, error, required, leftIcon, rightSlot, valid, id }}
      className={fieldClassName}
    >
      {(aria) => (
        <input ref={ref} type={type} inputMode={inputMode} className={cx('field__input', className)} {...aria} {...rest} />
      )}
    </FormField>
  )
})

/* ---------- PasswordField ---------- */

export const PasswordField = forwardRef<HTMLInputElement, Omit<TextFieldProps, 'type' | 'rightSlot'>>(
  function PasswordField({ autoComplete = 'current-password', ...props }, ref) {
    const [shown, setShown] = useState(false)
    const { t } = useT()
    return (
      <TextField
        ref={ref}
        {...props}
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        rightSlot={
          <button
            type="button"
            className="field__icon-btn"
            aria-pressed={shown}
            aria-label={shown ? t('password.hide') : t('password.show')}
            onClick={() => setShown((s) => !s)}
            onMouseDown={(e) => e.preventDefault()}
          >
            {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        }
      />
    )
  },
)

/* ---------- SearchField ---------- */

export interface SearchFieldProps extends Omit<TextFieldProps, 'type' | 'leftIcon' | 'rightSlot'> {
  onDebouncedChange?: (value: string) => void
  debounceMs?: number
  loading?: boolean
}

export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  { onDebouncedChange, debounceMs = 300, loading, onChange, onKeyDown, value, defaultValue, ...props },
  ref,
) {
  const { t } = useT()
  const inner = useRef<HTMLInputElement | null>(null)
  const [text, setText] = useState(String(value ?? defaultValue ?? ''))
  const timer = useRef<number | undefined>(undefined)
  const current = value !== undefined ? String(value) : text

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const emit = (v: string) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => onDebouncedChange?.(v), debounceMs)
  }
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    setText(e.target.value)
    onChange?.(e)
    emit(e.target.value)
  }
  const clear = () => {
    setText('')
    const el = inner.current
    if (el) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(el, '')
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.focus()
    }
    window.clearTimeout(timer.current)
    onDebouncedChange?.('')
  }
  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e)
    if (e.key === 'Escape' && current) {
      e.preventDefault()
      clear()
    }
  }

  return (
    <TextField
      {...props}
      ref={(el) => {
        inner.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      }}
      type="search"
      leftIcon={<Search size={20} />}
      value={value}
      defaultValue={defaultValue}
      onChange={handleChange}
      onKeyDown={handleKey}
      aria-busy={loading || undefined}
      rightSlot={
        loading ? (
          <span className="btn__spinner field__spinner" aria-hidden="true" />
        ) : current ? (
          <button type="button" className="field__icon-btn" aria-label={t('common.clearSearch')} onClick={clear}>
            <X size={20} aria-hidden="true" />
          </button>
        ) : undefined
      }
    />
  )
})

/* ---------- Textarea ---------- */

export interface TextareaProps
  extends SharedFieldProps,
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'required'> {
  fieldClassName?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, required, valid, id, className, fieldClassName, rows = 4, maxLength, onChange, value, defaultValue, ...rest },
  ref,
) {
  const { t } = useT()
  const [len, setLen] = useState(String(value ?? defaultValue ?? '').length)
  const count = value !== undefined ? String(value).length : len
  const left = maxLength !== undefined ? maxLength - count : undefined
  const announce =
    maxLength !== undefined && left !== undefined && (count >= maxLength * 0.9 || left <= 0)
      ? left <= 0
        ? t('common.charLimitReached')
        : t('common.charsLeft', { n: left })
      : ''
  return (
    <FormField
      {...{ label, hint, error, required, valid, id }}
      className={fieldClassName}
      footer={
        maxLength !== undefined && (
          <>
            <p className="field__counter" aria-live="off">
              {count}/{maxLength}
            </p>
            <span className="visually-hidden" role="status" aria-live="polite">
              {announce}
            </span>
          </>
        )
      }
    >
      {(aria) => (
        <textarea
          ref={ref}
          rows={Math.max(4, rows)}
          maxLength={maxLength}
          value={value}
          defaultValue={defaultValue}
          className={cx('field__input field__textarea', className)}
          onChange={(e) => {
            setLen(e.target.value.length)
            onChange?.(e)
          }}
          {...aria}
          {...rest}
        />
      )}
    </FormField>
  )
})

/* ---------- Select ---------- */

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps
  extends SharedFieldProps,
    Omit<SelectHTMLAttributes<HTMLSelectElement>, 'required'> {
  options: SelectOption[]
  placeholder?: string
  fieldClassName?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, required, valid, leftIcon, id, className, fieldClassName, options, placeholder, defaultValue, value, ...rest },
  ref,
) {
  const { t } = useT()
  return (
    <FormField {...{ label, hint, error, required, valid, leftIcon, id }} className={fieldClassName}>
      {(aria) => (
        <>
          <select
            ref={ref}
            className={cx('field__input field__select', className)}
            value={value}
            defaultValue={value === undefined ? (defaultValue ?? '') : undefined}
            {...aria}
            {...rest}
          >
            <option value="" disabled>
              {placeholder ?? t('common.selectOption')}
            </option>
            {options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="field__chevron" aria-hidden="true" />
        </>
      )}
    </FormField>
  )
})

/* ---------- Checkbox ---------- */

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string
  description?: string
  indeterminate?: boolean
  error?: string
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, indeterminate, error, id, className, ...rest },
  ref,
) {
  const auto = useId()
  const cid = id ?? `c${auto}`
  const inner = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (inner.current) inner.current.indeterminate = !!indeterminate
  }, [indeterminate])
  const descId = description ? `${cid}-desc` : undefined
  const errId = error ? `${cid}-err` : undefined
  return (
    <div className={cx('check', className)}>
      <label className="check__row" htmlFor={cid}>
        <input
          ref={(el) => {
            inner.current = el
            if (typeof ref === 'function') ref(el)
            else if (ref) ref.current = el
          }}
          id={cid}
          type="checkbox"
          className="check__input"
          aria-describedby={[errId, descId].filter(Boolean).join(' ') || undefined}
          aria-invalid={error ? true : undefined}
          {...rest}
        />
        <span className="check__box" aria-hidden="true" />
        <span className="check__text">
          <span className="check__label">{label}</span>
          {description && (
            <span className="check__desc" id={descId}>
              {description}
            </span>
          )}
        </span>
      </label>
      {error && (
        <p className="field__error" id={errId}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
})

/* ---------- Radio group ---------- */

export interface RadioOption {
  value: string
  label: string
  disabled?: boolean
  /** Decorative visual shown with the label (choice variants only), e.g. an Emoji. */
  icon?: ReactNode
}

/**
 * Visual style. 'list' is the classic radio list; the others are the casual choice pickers
 * (still native radios in a fieldset): 'cards' rounded cards, 'pills' wrapping segmented pills,
 * 'chips' a grid of pills, 'tiles' icon tiles whose text label is visually hidden.
 */
export type RadioGroupVariant = 'list' | 'cards' | 'pills' | 'chips' | 'tiles'

export interface RadioGroupProps {
  legend: string
  name: string
  options: RadioOption[]
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  onBlur?: () => void
  error?: string
  hint?: string
  variant?: RadioGroupVariant
  /** Fieldset id (also the prefix of the error and hint ids). */
  id?: string
  className?: string
  disabled?: boolean
  /** Shows the "(required)" marker on the legend and marks the radios required. */
  required?: boolean
}

export function RadioGroup({
  legend,
  name,
  options,
  value,
  defaultValue,
  onChange,
  onBlur,
  error,
  hint,
  variant = 'list',
  id,
  className,
  disabled,
  required,
}: RadioGroupProps) {
  const { t } = useT()
  const auto = useId()
  const groupId = id ?? `r${auto}`
  const errorId = error ? `${groupId}-error` : undefined
  const hintId = hint ? `${groupId}-hint` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  const choice = variant !== 'list'
  const inputProps = (o: RadioOption) => ({
    type: 'radio' as const,
    name,
    value: o.value,
    disabled: disabled || o.disabled,
    checked: value !== undefined ? value === o.value : undefined,
    defaultChecked: value === undefined ? defaultValue === o.value : undefined,
    onChange: () => onChange?.(o.value),
    onBlur,
    required,
    'aria-invalid': error ? (true as const) : undefined,
  })
  return (
    <fieldset
      id={groupId}
      className={cx('radio-group', choice && `choice-group choice-group--${variant}`, error && 'has-error', className)}
      aria-describedby={describedBy}
    >
      <legend className="field__label">
        {legend}
        {required && <span className="field__req"> {t('common.required')}</span>}
      </legend>
      {hint && (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {choice ? (
        <div className="choice-group__items">
          {options.map((o) => (
            <label key={o.value} className="choice">
              <input className="choice__input" {...inputProps(o)} />
              <span className="choice__body">
                {o.icon && (
                  <span className="choice__icon" aria-hidden="true">
                    {o.icon}
                  </span>
                )}
                <span className={variant === 'tiles' ? 'visually-hidden' : 'choice__label'}>{o.label}</span>
                <span className="choice__check" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
              </span>
            </label>
          ))}
        </div>
      ) : (
        options.map((o) => (
          <label key={o.value} className="check__row">
            <input className="check__input" {...inputProps(o)} />
            <span className="check__box check__box--radio" aria-hidden="true" />
            <span className="check__text">
              <span className="check__label">{o.label}</span>
            </span>
          </label>
        ))
      )}
      {error && (
        <p className="field__error" id={errorId}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </fieldset>
  )
}

/* ---------- Switch ---------- */

export interface SwitchProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  id?: string
  /** The "On"/"Off" words beside the label. */
  showState?: boolean
}

export function Switch({ label, checked, onChange, disabled, id, showState = true }: SwitchProps) {
  const { t } = useT()
  const auto = useId()
  const sid = id ?? `s${auto}`
  return (
    <div className="switch">
      <button
        id={sid}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${sid}-label`}
        disabled={disabled}
        className="switch__track"
        onClick={() => onChange(!checked)}
      >
        <span className="switch__thumb" />
      </button>
      <label id={`${sid}-label`} htmlFor={sid} className="switch__label">
        {label}
        {showState && (
          <span className="switch__state" aria-hidden="true">
            {checked ? t('common.on') : t('common.off')}
          </span>
        )}
      </label>
    </div>
  )
}
