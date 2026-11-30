import { useCallback, useEffect, useRef, useState } from 'react'
import type { FieldErrors, FieldPath, FieldValues, UseFormReturn } from 'react-hook-form'
import type { SummaryError } from '../../components/ui/FormErrorSummary'
import { useRevalidateOnLocale } from './useRevalidateOnLocale'

/**
 * Focus rules shared by the forms (spec 3 and 12): one invalid field gets focus, two or more
 * show the error summary and focus it. Also applies server 422 messages to fields.
 */
export function useFormFocus<T extends FieldValues>(form: UseFormReturn<T>, ids: Record<string, string>) {
  const [summary, setSummary] = useState<SummaryError[]>([])
  const summaryRef = useRef<HTMLDivElement>(null)
  const focusPending = useRef(false)

  // Focus the summary once it is in the DOM.
  useEffect(() => {
    if (focusPending.current && summary.length > 1) {
      focusPending.current = false
      summaryRef.current?.focus()
    }
  }, [summary])

  const show = useCallback(
    (entries: { name: string; message: string }[]) => {
      if (entries.length === 0) return
      if (entries.length === 1) {
        setSummary([])
        form.setFocus(entries[0].name as FieldPath<T>)
        return
      }
      focusPending.current = true
      setSummary(entries.map((e) => ({ fieldId: ids[e.name] ?? e.name, message: e.message })))
    },
    [form, ids],
  )

  const onInvalid = useCallback(
    (errors: FieldErrors<T>) => {
      const order = Object.keys(ids)
      const entries = order
        .map((name) => ({ name, message: (errors as Record<string, { message?: string } | undefined>)[name]?.message }))
        .filter((e): e is { name: string; message: string } => Boolean(e.message))
      show(entries)
    },
    [ids, show],
  )

  /** Sets server messages on their fields (first message per field) and moves focus. */
  const applyServerFields = useCallback(
    (fields: Record<string, string>) => {
      const entries: { name: string; message: string }[] = []
      for (const name of Object.keys(ids)) {
        const message = fields[name]
        if (!message) continue
        form.setError(name as FieldPath<T>, { type: 'server', message })
        entries.push({ name, message })
      }
      show(entries)
    },
    [form, ids, show],
  )

  const clearSummary = useCallback(() => setSummary([]), [])

  // After a language switch, refresh a visible summary with the re-validated messages (no focus move).
  const refreshSummary = useCallback(() => {
    setSummary((current) => {
      if (current.length === 0) return current
      return Object.keys(ids)
        .map((name) => ({ name, message: form.getFieldState(name as FieldPath<T>).error?.message }))
        .filter((e): e is { name: string; message: string } => Boolean(e.message))
        .map((e) => ({ fieldId: ids[e.name] ?? e.name, message: e.message }))
    })
  }, [form, ids])
  useRevalidateOnLocale(form, refreshSummary)

  return { summary, summaryRef, onInvalid, applyServerFields, clearSummary }
}
