import { useGameStats } from '../practice/games/useGameStats'
import { useSpellStats } from '../practice/spelling/useSpellStats'
import { useVocabProgress } from '../vocabulary/hooks'

const sum = (values: readonly number[]) => values.reduce((total, v) => total + v, 0)

/**
 * The practice numbers of the Progress page. Their windows are fixed by the API (14 days for reviews, 30 days for
 * spelling and games), so the page's time range does not apply. Accuracy of the three kinds is kept apart: they are
 * measured differently.
 */
export function usePracticeProgress() {
  const vocab = useVocabProgress()
  const spell = useSpellStats()
  const games = useGameStats()
  const data = vocab.data

  const reviews = sum((data?.last_14_days ?? []).map((d) => d.reviews))
  const lab = data?.lab_accuracy_30d
  const answered = sum((lab ?? []).map((c) => c.answered))
  const gameStats = games.data ?? []
  const spellStats = spell.data ?? []
  const scores = gameStats.map((g) => g.avg_score_pct_30d).filter((v): v is number => v !== null)

  return {
    vocab,
    isPending: vocab.isPending || spell.isPending || games.isPending,
    data,
    spellStats,
    gameStats,
    reviews,
    /** 0..1, null when nothing was answered in the window. */
    spelling: answered === 0 ? null : sum((lab ?? []).map((c) => c.correct)) / answered,
    spellingAnswered: answered,
    /** Plain mean (0..100) of the 30-day averages of the games played. */
    gameScore: scores.length === 0 ? null : sum(scores) / scores.length,
    gamesScored: scores.length,
    nothingPractised:
      data !== undefined && data.words.total === 0 && reviews === 0 && answered === 0 && sum(gameStats.map((g) => g.sessions)) + sum(spellStats.map((s) => s.sessions)) === 0,
  }
}
