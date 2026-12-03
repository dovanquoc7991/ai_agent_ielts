import { useState, type ReactNode } from 'react'
import { useT } from '../../i18n/i18nContext'
import { readDisplay, type DisplaySettings } from './logic/display'
import './exam-player.css'

interface Props {
  header?: ReactNode
  footer?: ReactNode
  /** Notices above the workspace (offline, restored, save failed). */
  notices?: ReactNode
  /** Text for the two live regions that exist from the first render (empty until something is announced). */
  polite?: string
  assertive?: string
  /** The candidate's contrast and text size; read from this device when the shell does not manage them. */
  display?: DisplaySettings
  /** Dialogs of the shell: inside the layout so they carry the same contrast and text size. */
  overlays?: ReactNode
  children: ReactNode
}

/**
 * Full-viewport, chrome-free exam shell: header, workspace and footer in a grid. No site header, sidebar, footer or
 * promotion strip. The page never scrolls; the panes inside do. The display options are attributes of this root, so
 * they reach only the player (and its dialogs), never the rest of the site.
 */
export function ExamPlayerLayout({ header, footer, notices, polite = '', assertive = '', display, overlays, children }: Props) {
  const { t } = useT()
  const [stored] = useState(() => readDisplay())
  const shown = display ?? stored
  return (
    <div className="xp-layout" data-contrast={shown.contrast} data-text-size={shown.textSize}>
      <a className="skip-link" href="#xp-questions">
        {t('exam.player.skipToQuestions')}
      </a>
      <a className="skip-link" href="#xp-navigator">
        {t('exam.player.skipToNavigator')}
      </a>
      {header ?? <div />}
      <main id="main" tabIndex={-1} className="xp-main">
        {notices && <div className="xp-notices">{notices}</div>}
        {children}
      </main>
      {footer ?? <div />}
      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {polite}
      </div>
      <div className="visually-hidden" role="alert" aria-live="assertive" aria-atomic="true">
        {assertive}
      </div>
      {overlays}
    </div>
  )
}
