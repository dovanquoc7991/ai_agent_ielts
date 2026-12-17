import type { AdminTopic } from '../../../api'
import type { MessageKey } from '../../../i18n/types'

/** The text the admin edits: the topic in the format of the vocabulary file. */
export const topicToJson = ({ id, name, levels }: AdminTopic) => JSON.stringify({ id, name, levels }, null, 2)

export type Problem = { key: MessageKey; vars?: Record<string, string> }
export type Parsed = { levels: unknown[]; id?: string } | { problem: Problem }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reads one topic, or takes this topic out of a whole vocabulary file. The words themselves are checked by the server. */
export function parseTopicJson(text: string, topicId: string): Parsed {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { problem: { key: 'admin.vocabulary.json.invalid', vars: { message: e instanceof Error ? e.message : '' } } }
  }
  if (isRecord(data) && Array.isArray(data.topics)) {
    data = data.topics.find((x) => isRecord(x) && x.id === topicId)
    if (!data) return { problem: { key: 'admin.vocabulary.json.noTopic', vars: { id: topicId } } }
  }
  if (!isRecord(data) || !Array.isArray(data.levels)) return { problem: { key: 'admin.vocabulary.json.shape' } }
  if (data.id !== undefined && data.id !== topicId) return { problem: { key: 'admin.vocabulary.json.otherTopic', vars: { id: String(data.id) } } }
  return { levels: data.levels, id: topicId }
}

/** Where a server message such as `levels.0.words.3.word` points to; `word` is the text of that row when it has one. */
export function locate(path: string, levels: unknown[]): { level: string; row: number | null; word: string | null } | null {
  const m = /^levels\.(\d+)(?:\.words\.(\d+))?/.exec(path)
  if (!m) return null
  const level = levels[Number(m[1])]
  const name = isRecord(level) && typeof level.name === 'string' ? level.name : `#${Number(m[1]) + 1}`
  if (m[2] === undefined) return { level: name, row: null, word: null }
  const row = isRecord(level) && Array.isArray(level.words) ? level.words[Number(m[2])] : null
  return { level: name, row: Number(m[2]) + 1, word: isRecord(row) && typeof row.word === 'string' ? row.word : null }
}
