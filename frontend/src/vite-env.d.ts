/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public Cloudflare Turnstile site key (ADR-011). Unset: the robot check widget is not rendered. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** "false" builds a Listening-only student exam area (no Reading). */
  readonly VITE_READING_ENABLED?: string
  readonly VITE_WRITING_ENABLED?: string
  /** "true" turns on the Speaking player and the Speaking tab of the catalog (off by default, Sprint 11). */
  readonly VITE_SPEAKING_ENABLED?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
