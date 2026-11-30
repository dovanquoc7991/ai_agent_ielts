import { useEffect, useRef } from 'react'
import type { FieldPath, FieldValues, UseFormReturn } from 'react-hook-form'
import { useT } from '../../i18n/i18nContext'

/**
 * Client validation messages come from `t`, so after a language switch the visible errors would
 * stay in the old language. Re-validates only the fields that currently show a client error (server
 * messages are kept as they are), then calls `onRevalidated`. Does nothing on first render.
 */
export function useRevalidateOnLocale<T extends FieldValues>(form: UseFormReturn<T>, onRevalidated?: () => void) {
  const { locale } = useT()
  const previous = useRef(locale)

  useEffect(() => {
    if (previous.current === locale) return
    previous.current = locale
    const errors = form.formState.errors as Record<string, { type?: unknown } | undefined>
    const names = Object.keys(errors).filter((name) => errors[name]?.type !== 'server') as FieldPath<T>[]
    if (names.length === 0) return
    void form.trigger(names).then(() => onRevalidated?.())
  }, [locale, form, onRevalidated])
}
