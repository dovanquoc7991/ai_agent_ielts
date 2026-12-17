import { useCallback, useMemo, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { completeDeckStep, queryKeys, type DeckEntry, type DeckStep, type VocabDeckDetail } from '../../../api'
import { useToast } from '../../../components/ui'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import { nextStep, stepNameKey, stepPracticePath } from '../deckSteps'
import { useExitLoader } from '../loading/loaderContext'
import { stagePath } from '../roadmap/levels'
import type { PracticeStep } from './DeckPractice'

/** Runs one session or quiz of a stage: only its words, saved when the round ends, with the way on to the next step. */
export function StepPractice({ deck, step, children }: { deck: VocabDeckDetail; step: DeckStep; children: (practice: PracticeStep, words: DeckEntry[]) => ReactNode }) {
  const { t } = useT()
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const exitLoader = useExitLoader()
  const { id } = deck
  const { kind, number, from, to } = step
  const words = useMemo(() => deck.words.slice(from - 1, to), [deck.words, from, to])

  const { mutate, data, isError, isPending, variables } = useMutation({
    mutationFn: (score: { correct: number; total: number }) => completeDeckStep(id, { kind, number, ...score }),
    retry: 1,
    // Also seen when the learner has already left the result screen.
    onError: () => toast.error(t(step.completed ? 'deckSteps.scoreFailed' : 'deckSteps.saveFailed')),
    onSuccess: (saved) => {
      qc.setQueryData<VocabDeckDetail>(queryKeys.vocab.deck(id), (old) => old && { ...old, ...saved })
      void qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
    },
  })
  const onFinish = useCallback((correct: number, total: number) => mutate({ correct, total }), [mutate])
  // A step finished earlier has already opened the next one, whatever happens to this save.
  const known = data?.steps ?? (step.completed ? deck.steps : undefined)
  const upNext = known && nextStep(known)

  const practice: PracticeStep = {
    quiz: kind === 'QUIZ',
    exitPath: stagePath(id),
    onFinish,
    actions: (again) => (
      <>
        {isError && (
          <p className="fc-note" role="alert">
            {t(step.completed ? 'deckSteps.scoreFailed' : 'deckSteps.saveFailed')}{' '}
            <Button size="sm" variant="secondary" onClick={() => variables && mutate(variables)}>
              {t('deckSteps.retry')}
            </Button>
          </p>
        )}
        <div className="fc-result__actions">
          {isPending && <Button loading>{t('deckSteps.saving')}</Button>}
          {upNext && (
            <Button
              onClick={() => {
                exitLoader()
                // Replaced, so that leaving the next step returns to the station and not to this result.
                void navigate(stepPracticePath(id, upNext), { replace: true })
              }}
            >
              {t('deckSteps.next', { step: t(stepNameKey(upNext), { n: upNext.number }) })}
            </Button>
          )}
          <Button variant="secondary" onClick={again}>
            {t('deckSteps.again')}
          </Button>
          <Button variant="secondary" onClick={exitLoader} to={stagePath(id)}>
            {t('deckSteps.toStage')}
          </Button>
        </div>
      </>
    ),
  }
  return children(practice, words)
}
