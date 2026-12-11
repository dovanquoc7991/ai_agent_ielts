import type { ReactElement } from 'react'
import { useT } from '../../../i18n/i18nContext'
import { nextSetting, type AnswerSetting } from './answerModes'

/* Hand-drawn two-tone icons: `fc-ico-l` is the light fill, currentColor the strong strokes. */
const ICONS: Record<AnswerSetting, ReactElement> = {
  type: (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect className="fc-ico-l" x="2.5" y="8" width="27" height="16" rx="4.5" />
      <rect x="2.5" y="8" width="27" height="16" rx="4.5" stroke="currentColor" strokeWidth="2" />
      <g fill="currentColor">
        <rect x="6.5" y="11.5" width="3.2" height="3" rx="1" />
        <rect x="11.2" y="11.5" width="3.2" height="3" rx="1" />
        <rect x="15.9" y="11.5" width="3.2" height="3" rx="1" />
        <rect x="20.6" y="11.5" width="3.2" height="3" rx="1" />
        <rect x="9" y="17.5" width="14" height="3" rx="1.5" />
      </g>
    </svg>
  ),
  arrange: (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect className="fc-ico-l" x="2" y="17" width="9" height="7" rx="2.5" stroke="currentColor" strokeWidth="2" />
      <rect className="fc-ico-l" x="21" y="17" width="9" height="7" rx="2.5" stroke="currentColor" strokeWidth="2" />
      <g transform="rotate(-8 16 9.5)">
        <rect x="9.5" y="5" width="13" height="9" rx="3" fill="currentColor" />
        <path d="M13.5 9.6h5M13.5 12h3" stroke="var(--surface)" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <path d="M16 27.5c-2-.3-3.5-1-4.3-2.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 3.2" opacity=".6" />
    </svg>
  ),
  choose: (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect className="fc-ico-l" x="3" y="4" width="26" height="6.5" rx="3.2" stroke="currentColor" strokeWidth="2" />
      <rect x="3" y="12.8" width="26" height="6.5" rx="3.2" fill="currentColor" />
      <path d="M8.2 14l2.2 2 3.8-4" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17.5 16h8" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" />
      <rect className="fc-ico-l" x="3" y="21.6" width="26" height="6.5" rx="3.2" stroke="currentColor" strokeWidth="2" />
    </svg>
  ),
  random: (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <g transform="rotate(-10 16 16)">
        <rect className="fc-ico-l" x="4.5" y="4.5" width="23" height="23" rx="6" stroke="currentColor" strokeWidth="2" />
        <g fill="currentColor">
          <circle cx="11.2" cy="11.2" r="2.1" />
          <circle cx="16" cy="16" r="2.1" />
          <circle cx="20.8" cy="20.8" r="2.1" />
          <circle cx="20.8" cy="11.2" r="2.1" />
          <circle cx="11.2" cy="20.8" r="2.1" />
        </g>
      </g>
    </svg>
  ),
}

/** One header icon with four states; pressing it moves to the next: type, arrange, choose, random. */
export function AnswerModeButton({ value, onChange }: { value: AnswerSetting; onChange: (next: AnswerSetting) => void }) {
  const { t } = useT()
  const label = t('deckPractice.mode.label', { mode: t(`deckPractice.mode.${value}`) })
  return (
    <button type="button" className="fcp__icon fcp__mode" aria-label={label} title={label} onClick={() => onChange(nextSetting(value))}>
      {ICONS[value]}
    </button>
  )
}
