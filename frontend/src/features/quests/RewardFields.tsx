import type { LevelInfo } from '../../api'
import { Select, Switch } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useGamificationOverview } from './hooks'
import { asTierKey } from './medals'

/** The select keeps the empty value for its own placeholder. */
const NO_TITLE = 'none'

export type RewardChoice = Pick<LevelInfo, 'show_aura' | 'title_key'>

interface FieldProps {
  value: RewardChoice
  disabled: boolean
  onChange: (change: Partial<RewardChoice>) => void
}

/** The aura choice of the profile edit form, beside the avatar picker; the form saves it. */
export function AuraSwitch({ value, disabled, onChange }: FieldProps) {
  const { t } = useT()
  return (
    <Switch label={t('quests.showAura')} showState={false} checked={value.show_aura} disabled={disabled} onChange={(show_aura) => onChange({ show_aura })} />
  )
}

/** The worn-title choice of the profile edit form; the form saves it. */
export function TitleSelect({ value, disabled, onChange }: FieldProps) {
  const { t } = useT()
  const badges = useGamificationOverview().data?.badges ?? []
  const titles = badges.flatMap((b) => {
    const key = b.earned ? asTierKey(b.key) : null
    return key ? [{ value: key as string, label: t(`quests.medalTitle.${key}`) }] : []
  })
  return (
    <Select
      label={t('quests.titles')}
      hint={titles.length === 0 ? t('quests.noMedals') : undefined}
      value={value.title_key ?? NO_TITLE}
      disabled={disabled || titles.length === 0}
      options={[{ value: NO_TITLE, label: t('quests.noTitle') }, ...titles]}
      onChange={(e) => onChange({ title_key: e.target.value === NO_TITLE ? null : e.target.value })}
    />
  )
}
