import { Button } from '../../components/ui/Button'
import { FormFeedback } from '../auth/FormFeedback'
import { useT } from '../../i18n/i18nContext'
import { AboutFields, AvatarField, LevelField, PurposeField, TargetFields } from './OnboardingFields'
import { ONBOARDING_FORM_ID, type OnboardingWizardState } from './useOnboardingWizard'
import './onboarding.css'

/** Step count with decorative dots (the text carries the meaning). */
function Progress({ step, total }: { step: number; total: number }) {
  const { t } = useT()
  return (
    <div className="onb-progress">
      <span>{t('onboarding.progress', { step: step + 1, total })}</span>
      <span className="onb-progress__dots" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={i <= step ? 'is-done' : undefined} />
        ))}
      </span>
    </div>
  )
}

/** Body of the onboarding dialog step (the host Modal supplies title, back arrow and footer). */
export function OnboardingStepBody({ wizard }: { wizard: OnboardingWizardState }) {
  const { step, total, form, idPrefix, submitting, failure, throttle } = wizard
  const props = { form, idPrefix, disabled: submitting, imageUrl: wizard.imageUrl, legacyEmoji: wizard.legacyEmoji }
  return (
    <>
      <Progress step={step} total={total} />
      <FormFeedback failure={failure} throttle={throttle} />
      <form
        id={ONBOARDING_FORM_ID}
        noValidate
        className="onb-form"
        aria-busy={submitting || undefined}
        onSubmit={(e) => {
          e.preventDefault()
          void wizard.submit()
        }}
      >
        {step === 0 && <AboutFields {...props} withDemographics={false} />}
        {step === 1 && (
          <>
            <AvatarField {...props} />
            <AboutFields {...props} withNickname={false} />
          </>
        )}
        {step === 2 && <PurposeField {...props} />}
        {step === 3 && <LevelField {...props} />}
        {step === 4 && <TargetFields {...props} />}
      </form>
    </>
  )
}

/**
 * Continue / Finish, submitting the step form from the dialog footer. Step 1 also offers Sign out,
 * so someone on a shared device or the wrong account is not stuck in the required survey.
 */
export function OnboardingFooter({
  wizard,
  onSignOut,
  signingOut,
}: {
  wizard: OnboardingWizardState
  onSignOut: () => void
  signingOut: boolean
}) {
  const { t } = useT()
  return (
    <>
      {wizard.step === 0 && (
        <Button variant="link" className="onb-signout" loading={signingOut} disabled={wizard.submitting} onClick={onSignOut}>
          {t('onboarding.signOut')}
        </Button>
      )}
      <Button
        type="submit"
        form={ONBOARDING_FORM_ID}
        size="lg"
        loading={wizard.submitting}
        aria-disabled={wizard.throttle.locked || undefined}
      >
        {wizard.isLast ? t('onboarding.finish') : t('onboarding.continue')}
      </Button>
    </>
  )
}
