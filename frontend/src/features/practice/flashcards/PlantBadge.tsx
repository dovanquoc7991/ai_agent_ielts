import wilted from '../../../assets/flashcards/plant-wilted.png'
import stage1 from '../../../assets/flashcards/plant-1.png'
import stage2 from '../../../assets/flashcards/plant-2.png'
import stage3 from '../../../assets/flashcards/plant-3.png'
import stage4 from '../../../assets/flashcards/plant-4.png'
import stage5 from '../../../assets/flashcards/plant-5.png'

/**
 * Picture for the answer panel. A wrong answer shows an earth-brown wilted plant; right answers grow it with the run
 * of right answers in a row: sprout, seedling, bud, flower, full bloom (stage 1 to 5). Pictures are in assets/flashcards.
 */
export type PlantStage = 'wilted' | 1 | 2 | 3 | 4 | 5

/** Each picture with its height as a share of the panel picture, so the plant visibly grows. */
const PLANTS: Record<PlantStage, { src: string; height: number }> = {
  wilted: { src: wilted, height: 0.8 },
  1: { src: stage1, height: 0.42 },
  2: { src: stage2, height: 0.56 },
  3: { src: stage3, height: 0.7 },
  4: { src: stage4, height: 0.84 },
  5: { src: stage5, height: 1 },
}

export function PlantBadge({ stage }: { stage: PlantStage }) {
  const { src, height } = PLANTS[stage]
  return (
    <span className="fc-plant" data-stage={stage} aria-hidden="true">
      <img src={src} alt="" draggable={false} style={{ height: `${height * 100}%` }} />
    </span>
  )
}
