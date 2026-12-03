import type { JsonObject } from '../../api'

/** Tolerant readers for JSON payloads (PHP serializes an empty object as `[]`). */
export const rec = (v: unknown): JsonObject => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as JsonObject) : {})
export const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
