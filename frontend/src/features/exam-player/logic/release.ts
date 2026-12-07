/**
 * Release switch for the Reading player (Sprint 9). On since ADR-018 (learners are served Listening and Reading, and a
 * full mock is Listening then Reading). While false, students see Listening only: no skill switch in the catalog, and
 * a Reading attempt keeps the player's "not available" notice.
 */
export const READING_ENABLED = true
