/**
 * Release switch for the Reading player (Sprint 9). On by default; a Listening-only hosting build sets
 * VITE_READING_ENABLED=false (no skill switch in the catalog, a Reading attempt keeps the "not available" notice).
 */
export const READING_ENABLED = import.meta.env.VITE_READING_ENABLED !== 'false'

/**
 * Release switch for the Speaking player and recorder (Sprint 11). On by default like Reading and Writing; a hosting build
 * without Speaking sets VITE_SPEAKING_ENABLED=false (no Speaking tab in the catalog, a Speaking attempt keeps the "not available" notice).
 */
export const SPEAKING_ENABLED = import.meta.env.VITE_SPEAKING_ENABLED !== 'false'

/**
 * Release switch for the Writing player and the AI feedback on the result page (Sprint 10). On by default; a hosting build
 * without Writing sets VITE_WRITING_ENABLED=false (no Writing tab in the catalog, a Writing attempt keeps the "not available" notice).
 */
export const WRITING_ENABLED = import.meta.env.VITE_WRITING_ENABLED !== 'false'
