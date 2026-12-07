import type { LucideIcon } from 'lucide-react'
import { BookOpen, ClipboardList, Headphones, Mic, PenLine } from 'lucide-react'
import type { ExamMode, ExamSkill } from '../../api'
import type { Translate } from '../../i18n/types'

export function formatDuration(minutes: number, t: Translate) {
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (hours > 0 && remainingMinutes > 0) {
    return t('library.duration.hoursMinutes', { hours, minutes: remainingMinutes })
  }
  if (hours > 0) return t('library.duration.hours', { hours })
  return t('library.duration.minutes', { minutes })
}

export type CoverTone = 'violet' | 'mint' | 'peach' | 'sky' | 'rose'

const SKILL_COVERS: Record<ExamSkill, { tone: CoverTone; icon: LucideIcon }> = {
  LISTENING: { tone: 'mint', icon: Headphones },
  READING: { tone: 'sky', icon: BookOpen },
  WRITING: { tone: 'peach', icon: PenLine },
  SPEAKING: { tone: 'rose', icon: Mic },
}

/** Fallback cover art when a test has no thumbnail: a tone and an icon keyed by skill (full mocks have none). */
export function coverOf(skill: ExamSkill | null, kind: ExamMode): { tone: CoverTone; icon: LucideIcon } {
  if (kind === 'FULL_MOCK' || skill === null) return { tone: 'violet', icon: ClipboardList }
  return SKILL_COVERS[skill] ?? { tone: 'violet', icon: ClipboardList }
}
