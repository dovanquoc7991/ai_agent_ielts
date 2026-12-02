import type { LucideIcon } from 'lucide-react'
import {
  BookOpen,
  ClipboardList,
  FileText,
  Headphones,
  Mic,
  PencilLine,
  Play,
  ScrollText,
} from 'lucide-react'
import type { MessageKey } from '../../i18n/types'

export type LibraryFilter = 'all' | 'full' | 'skill' | 'part' | 'course'
export type LibraryPlan = 'plus' | 'premium'
type CoverTone = 'violet' | 'mint' | 'peach' | 'sky' | 'rose' | 'amber'

interface ResourceBase {
  id: string
  title: string
  imageUrl?: string
  icon: LucideIcon
  coverTone: CoverTone
  addedAt: number
  isNew?: boolean
  requiredPlan?: LibraryPlan
}

export interface TestResource extends ResourceBase {
  kind: 'test'
  category: 'full' | 'skill' | 'part'
  tagKey: MessageKey
  questionCount: number
  durationMinutes: number
  progressPercent?: number
  resumeContext?: string
}

export interface CourseResource extends ResourceBase {
  kind: 'course'
  category: 'course'
  tagKey: MessageKey
  format: 'video' | 'article'
  lessonCount: number
  durationMinutes: number
  includesTest: boolean
  progressPercent?: number
  resumeContext?: string
}

export type LibraryResource = TestResource | CourseResource

/** Temporary catalog data; replace this source with the library API when it is available. */
export const SAMPLE_LIBRARY_RESOURCES: LibraryResource[] = [
  {
    id: 'cambridge-academic-07',
    kind: 'test',
    category: 'full',
    title: 'Cambridge IELTS Academic Practice 07',
    tagKey: 'library.tags.fullTest',
    questionCount: 40,
    durationMinutes: 165,
    addedAt: 1,
    progressPercent: 68,
    resumeContext: 'Listening · Section 3',
    requiredPlan: 'plus',
    icon: ClipboardList,
    coverTone: 'violet',
  },
  {
    id: 'listening-maps',
    kind: 'test',
    category: 'skill',
    title: 'Maps & Directions: Listening Practice',
    tagKey: 'library.tags.listening',
    questionCount: 10,
    durationMinutes: 18,
    addedAt: 5,
    isNew: true,
    icon: Headphones,
    coverTone: 'mint',
  },
  {
    id: 'speaking-part-two',
    kind: 'test',
    category: 'part',
    title: 'Cue Cards: People & Experiences',
    tagKey: 'library.tags.speakingPartTwo',
    questionCount: 12,
    durationMinutes: 25,
    addedAt: 2,
    requiredPlan: 'premium',
    icon: Mic,
    coverTone: 'peach',
  },
  {
    id: 'writing-task-two-course',
    kind: 'course',
    category: 'course',
    title: 'IELTS Writing: Build a Better Task 2',
    tagKey: 'library.tags.videoCourse',
    format: 'video',
    lessonCount: 8,
    durationMinutes: 200,
    addedAt: 6,
    includesTest: true,
    requiredPlan: 'plus',
    isNew: true,
    icon: Play,
    coverTone: 'sky',
  },
  {
    id: 'reading-matching-headings',
    kind: 'test',
    category: 'skill',
    title: 'Matching Headings: Find the Main Idea',
    tagKey: 'library.tags.readingSkill',
    questionCount: 13,
    durationMinutes: 20,
    addedAt: 8,
    isNew: true,
    icon: FileText,
    coverTone: 'rose',
  },
  {
    id: 'vocabulary-article-course',
    kind: 'course',
    category: 'course',
    title: 'Build Your IELTS Vocabulary Habit',
    tagKey: 'library.tags.articleCourse',
    format: 'article',
    lessonCount: 5,
    durationMinutes: 70,
    addedAt: 3,
    includesTest: false,
    icon: BookOpen,
    coverTone: 'amber',
  },
  {
    id: 'speaking-confidence-course',
    kind: 'course',
    category: 'course',
    title: 'IELTS Speaking Confidence',
    tagKey: 'library.tags.videoCourse',
    format: 'video',
    lessonCount: 6,
    durationMinutes: 210,
    includesTest: true,
    addedAt: 9,
    icon: Mic,
    coverTone: 'rose',
  },
  {
    id: 'reading-part-one',
    kind: 'test',
    category: 'part',
    title: 'Reading Passage 1: Matching Information',
    tagKey: 'library.tags.readingPartOne',
    questionCount: 13,
    durationMinutes: 20,
    addedAt: 7,
    requiredPlan: 'plus',
    isNew: true,
    icon: ScrollText,
    coverTone: 'violet',
  },
  {
    id: 'speaking-part-one',
    kind: 'test',
    category: 'part',
    title: 'Speaking Part 1: Familiar Topics',
    tagKey: 'library.tags.speakingPartOne',
    questionCount: 15,
    durationMinutes: 12,
    addedAt: 4,
    icon: PencilLine,
    coverTone: 'mint',
  },
]

export const MAX_NEW_LIBRARY_ITEMS = 3
