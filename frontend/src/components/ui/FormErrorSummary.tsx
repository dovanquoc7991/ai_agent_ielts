import { forwardRef } from 'react'
import { Alert } from './Alert'
import './account.css'

export interface SummaryError {
  fieldId: string
  message: string
}

export interface FormErrorSummaryProps {
  errors: SummaryError[]
  title?: string
}

/**
 * Shown only with 2+ errors after a submit attempt. role="alert" so it is announced when it
 * appears; the parent moves focus to the wrapper. Each item focuses its field.
 */
export const FormErrorSummary = forwardRef<HTMLDivElement, FormErrorSummaryProps>(function FormErrorSummary(
  { errors, title = 'Please fix the following' },
  ref,
) {
  if (errors.length < 2) return null
  return (
    <div ref={ref} tabIndex={-1} className="form-summary-wrap">
      <Alert tone="error" title={title} role="alert">
        <ul className="form-summary__list">
          {errors.map((e) => (
            <li key={e.fieldId}>
              <a
                href={`#${e.fieldId}`}
                onClick={(ev) => {
                  ev.preventDefault()
                  document.getElementById(e.fieldId)?.focus()
                }}
              >
                {e.message}
              </a>
            </li>
          ))}
        </ul>
      </Alert>
    </div>
  )
})
