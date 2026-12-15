/**
 * Release switch for the Reading player (Sprint 9). On by default; a Listening-only hosting build sets
 * VITE_READING_ENABLED=false (no skill switch in the catalog, a Reading attempt keeps the "not available" notice).
 */
export const READING_ENABLED = import.meta.env.VITE_READING_ENABLED !== 'false'

/**
 * Release switch for the Speaking player (Sprint 11). OFF by default: only VITE_SPEAKING_ENABLED=true turns it on. While
 * off there is no Speaking tab in the catalog and a Speaking attempt keeps the "not available" notice.
 */
export const SPEAKING_ENABLED = import.meta.env.VITE_SPEAKING_ENABLED === 'true'

/**
 * Release switch for the Writing player and the AI feedback on the result page (Sprint 10). On by default; a hosting build
 * without Writing sets VITE_WRITING_ENABLED=false (no Writing tab in the catalog, a Writing attempt keeps the "not available" notice).
 */
export const WRITING_ENABLED = import.meta.env.VITE_WRITING_ENABLED !== 'false'
