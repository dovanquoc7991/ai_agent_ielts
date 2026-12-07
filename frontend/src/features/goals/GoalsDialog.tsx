import { useRef, useState, type FormEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { updateMe } from '../../api'
import { Button } from '../../components/ui/Button'
import type { EmojiName } from '../../components/ui/emojiAssets'
import { TextField } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { useToast } from '../../components/ui/toastContext'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { useAuth } from '../auth/authContext'
import { classifyFormError, type FormFailure } from '../auth/formErrors'
import { FormFeedback } from '../auth/FormFeedback'
import { formatDuration } from '../library/libraryUtils'
import { formatBand } from '../onboarding/options'
import { ChoiceCard } from './ChoiceCard'
import { ChoicePills } from './ChoicePills'
import { GoalsHero } from './GoalsHero'
import {
  BAND_PILLS,
  DAILY_PRESETS,
  DAYS_PER_WEEK,
  daysPerWeekOf,
  DEFAULT_GOALS,
  deriveGoals,
  effectiveGoals,
  GOAL_FIELDS,
  GOAL_LIMITS,
  GOAL_PERIODS,
  presetFor,
  SUGGESTED_DAILY,
  SUGGESTED_DAYS,
  validateGoals,
  type GoalPeriod,
  type PresetKey,
  type StudyGoals,
} from './goals'
import './goals.css'

const API_FIELDS = [...GOAL_PERIODS.map((p) => GOAL_FIELDS[p]), 'target_band'] as const
const fieldId = (period: GoalPeriod) => `goals-${period}`
const PRESET_EMOJI: Record<PresetKey, EmojiName> = { light: 'open-book', steady: 'stopwatch', focused: 'writing-hand', boost: 'graduation-cap' }
const BAND_NOTE: Record<string, MessageKey> = {
  '5.5': 'goals.bandNotes.b55',
  '6.0': 'goals.bandNotes.b60',
  '6.5': 'goals.bandNotes.b65',
  '7.0': 'goals.bandNotes.b70',
  '7.5': 'goals.bandNotes.b75',
  '8.0': 'goals.bandNotes.b80',
  '8.5': 'goals.bandNotes.b85',
  '9.0': 'goals.bandNotes.b90',
}

type Values = Record<GoalPeriod, string>
const toValues = (g: StudyGoals): Values => ({ daily: String(g.daily), weekly: String(g.weekly), monthly: String(g.monthly) })
/** The goals as numbers when all three are valid, else null. */
const numbersOf = (v: Values): StudyGoals | null => (Object.keys(validateGoals(v)).length > 0 ? null : { daily: Number(v.daily), weekly: Number(v.weekly), monthly: Number(v.monthly) })

/**
 * "Set your goals", casual version: a daily-time preset card, days per week and a target band pill, with the exact
 * daily / weekly / monthly minutes in an expandable section. The presets and the exact fields stay in sync: choosing a
 * card or a day derives the three numbers, editing a number selects the matching card and day (or none, "custom").
 * Save patches /me and updates the signed-in user so every goal card refreshes. Mounted only while open, so "Not now"
 * discards the edits.
 */
export function GoalsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  // Open with focus on the dialog title, not on the first choice card (which would look pre-selected).
  const titleRef = useRef<HTMLHeadingElement>(null)
  const toast = useToast()
  const { user, setUser } = useAuth()
  const stored = user?.learning_goals
  const neverSet = stored?.daily_study_minutes == null && stored?.weekly_study_minutes == null && stored?.monthly_study_minutes == null
  // A learner who never chose goals starts from the suggestion (60 minutes, 5 days); others from their own goals.
  const [values, setValues] = useState<Values>(() => toValues(neverSet ? deriveGoals(SUGGESTED_DAILY, SUGGESTED_DAYS) : effectiveGoals(stored)))
  const [band, setBand] = useState(formatBand(stored?.target_band))
  const [expanded, setExpanded] = useState(() => {
    const start = neverSet ? deriveGoals(SUGGESTED_DAILY, SUGGESTED_DAYS) : effectiveGoals(stored)
    return presetFor(start.daily) === null || daysPerWeekOf(start) === null
  })
  const [touched, setTouched] = useState<Partial<Record<GoalPeriod, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<FormFailure | null>(null)
  const [saving, setSaving] = useState(false)
  /** Opens the exact section and focuses a field once it has rendered. */
  const focusField = (period: GoalPeriod) => {
    setExpanded(true)
    requestAnimationFrame(() => document.getElementById(fieldId(period))?.focus())
  }

  const errors = validateGoals(values)
  const numbers = numbersOf(values)
  const selectedPreset = numbers ? presetFor(numbers.daily) : null
  const selectedDays = numbers ? daysPerWeekOf(numbers) : null
  const savedBandExtra = band !== '' && !BAND_PILLS.some((b) => formatBand(b) === band) ? band : null

  const setAll = (next: StudyGoals) => {
    setValues(toValues(next))
    setServerErrors({})
  }
  const choosePreset = (minutes: number) => setAll(deriveGoals(minutes, selectedDays ?? SUGGESTED_DAYS))
  const chooseDays = (days: number) => setAll(deriveGoals(numbers?.daily ?? (Number(values.daily) > 0 ? Number(values.daily) : SUGGESTED_DAILY), days))
  const setValue = (period: GoalPeriod, value: string) => {
    setValues((v) => ({ ...v, [period]: value }))
    setServerErrors((e) => ({ ...e, [GOAL_FIELDS[period]]: '' }))
  }
  const errorOf = (period: GoalPeriod): string | undefined => {
    const key = errors[period]
    if (key && (submitted || touched[period])) return t(key)
    return serverErrors[GOAL_FIELDS[period]] || undefined
  }
  const hintOf = (period: GoalPeriod) => {
    const n = Number(values[period])
    return Number.isInteger(n) && n > 0 ? t('goals.about', { duration: formatDuration(n, t) }) : undefined
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFailure(null)
    const first = GOAL_PERIODS.find((p) => errors[p])
    if (first) {
      focusField(first)
      return
    }
    if (saving) return
    setSaving(true)
    try {
      const res = await updateMe({
        daily_study_minutes: Number(values.daily),
        weekly_study_minutes: Number(values.weekly),
        monthly_study_minutes: Number(values.monthly),
        target_band: band === '' ? null : Number(band),
      })
      setUser(res.data)
      toast.success(t('goals.saved'))
      onClose()
    } catch (err) {
      const f = classifyFormError(err, { fields: API_FIELDS })
      if (f.kind === 'fields') {
        setServerErrors(f.fields)
        const firstServer = GOAL_PERIODS.find((p) => f.fields[GOAL_FIELDS[p]])
        if (firstServer) focusField(firstServer)
      }
      setFailure(f)
      setSaving(false)
    }
  }

  const bandOptions = [
    ...BAND_PILLS.map((b) => ({ value: formatBand(b), label: formatBand(b) })),
    ...(savedBandExtra ? [{ value: savedBandExtra, label: savedBandExtra }] : []),
    { value: '', label: t('goals.bandNone') },
  ]
  const bandNote = band === '' ? t('goals.bandNotes.none') : BAND_NOTE[band] ? t(BAND_NOTE[band]) : t('goals.bandNotes.other', { band })

  return (
    <Modal
      open
      onClose={onClose}
      title={t('goals.title')}
      titleRef={titleRef}
      initialFocusRef={titleRef}
      description={t('goals.subtitle')}
      size="md"
      className="goals-modal"
      dismissible={!saving}
      footer={
        <>
          <Button variant="link" size="sm" className="goals-footer__reset" onClick={() => setAll(DEFAULT_GOALS)}>
            {t('goals.reset')}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('goals.later')}
          </Button>
          <Button type="submit" form="goals-form" loading={saving}>
            {t('goals.save')}
          </Button>
        </>
      }
    >
      <GoalsHero />
      <form id="goals-form" className="goals-form" onSubmit={(e) => void submit(e)} noValidate>
        <FormFeedback failure={failure} />

        <section className="goals-section">
          <p id="goals-daily-q" className="goals-section__q">
            {t('goals.dailyQuestion')}
          </p>
          <div className="goals-cards" role="group" aria-labelledby="goals-daily-q">
            {DAILY_PRESETS.map((p) => (
              <ChoiceCard
                key={p.key}
                emoji={PRESET_EMOJI[p.key]}
                name={t(`goals.presets.${p.key}`)}
                detail={formatDuration(p.minutes, t)}
                selected={selectedPreset === p.key}
                onSelect={() => choosePreset(p.minutes)}
              />
            ))}
          </div>
        </section>

        <section className="goals-section">
          <p id="goals-days-q" className="goals-section__q">
            {t('goals.daysQuestion')}
          </p>
          <ChoicePills
            labelledBy="goals-days-q"
            options={DAYS_PER_WEEK.map((d) => ({ value: d, label: t('goals.days', { count: d }) }))}
            value={selectedDays ?? undefined}
            onChange={chooseDays}
          />
          {numbers && (
            <p className="goals-summary" role="status">
              {t('goals.summary', { week: formatDuration(numbers.weekly, t), month: formatDuration(numbers.monthly, t) })}
            </p>
          )}
        </section>

        <section className="goals-section">
          <p id="goals-band-q" className="goals-section__q">
            {t('goals.bandQuestion')}
          </p>
          <ChoicePills labelledBy="goals-band-q" options={bandOptions} value={band} onChange={setBand} />
          <p className="goals-note">{bandNote}</p>
          {serverErrors.target_band && <p className="field__error">{serverErrors.target_band}</p>}
        </section>

        <section className="goals-section goals-exact">
          <button type="button" className="goals-exact__toggle" aria-expanded={expanded} aria-controls="goals-exact" onClick={() => setExpanded((v) => !v)}>
            {t('goals.customize')}
            <ChevronDown size={16} aria-hidden="true" className={expanded ? 'is-open' : undefined} />
          </button>
          {expanded && (
            <div id="goals-exact" className="goals-exact__fields">
              {(selectedPreset === null || selectedDays === null) && <p className="goals-note">{t('goals.customNote')}</p>}
              {GOAL_PERIODS.map((period) => (
                <TextField
                  key={period}
                  id={fieldId(period)}
                  label={t(`goals.${period}`)}
                  type="number"
                  inputMode="numeric"
                  min={GOAL_LIMITS[period].min}
                  max={GOAL_LIMITS[period].max}
                  step={5}
                  required
                  value={values[period]}
                  hint={hintOf(period)}
                  error={errorOf(period)}
                  onChange={(e) => setValue(period, e.target.value)}
                  onBlur={() => setTouched((v) => ({ ...v, [period]: true }))}
                />
              ))}
            </div>
          )}
        </section>
      </form>
    </Modal>
  )
}
