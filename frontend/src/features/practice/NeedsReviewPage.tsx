import { MyWordsList } from './MyWordsPage'
import { SpellMistakesSection } from './spelling/SpellMistakesSection'

/** "Past mistakes": the words and spelling items answered wrong while practising. Words merely due are not here. */
export default function NeedsReviewPage() {
  return <MyWordsList missed after={<SpellMistakesSection />} />
}
