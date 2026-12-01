import type { Messages } from './messages/en'

export type Locale = 'en' | 'vi'

export const LOCALES: readonly Locale[] = ['en', 'vi']

/** Every dictionary entry, as a dotted path ("nav.home"). A typo fails type checking. */
export type MessageKey = Leaves<Messages>

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>
}[keyof T & string]

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> }

export type TranslateVars = Record<string, string | number>

export type Translate = (key: MessageKey, vars?: TranslateVars) => string
