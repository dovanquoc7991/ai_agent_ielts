import { MyWordsList } from './MyWordsPage'
import { SpellMistakesSection } from './spelling/SpellMistakesSection'

/** The words that need review now, listed like the words of a deck, plus the spelling items answered wrong. */
export default function NeedsReviewPage() {
  return <MyWordsList due after={<SpellMistakesSection />} />
}
