import { useState } from 'react'
import { useT } from '../../i18n/i18nContext'
import { CONTRASTS, readDisplay, TEXT_SIZES, writeDisplay, type Contrast, type DisplaySettings, type TextSize } from '../exam-player/logic/display'
import { Segmented, SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

/** Text size and contrast of the exam player, kept on this device (the player reads the same storage key). */
export function ExamDisplaySettings() {
  const { t } = useT()
  const feedback = useSaveFeedback()
  const [display, setDisplay] = useState<DisplaySettings>(() => readDisplay())

  const change = (patch: Partial<DisplaySettings>) => {
    const next = { ...display, ...patch }
    setDisplay(next)
    // Storage can be unavailable: the choice then lasts until reload, as in the player.
    if (writeDisplay(next)) feedback.saved()
  }

  return (
    <SettingsSection id="exam" title={t('settings.exam.title')} description={t('settings.exam.description')}>
      <SettingRow id="settings-text-size" label={t('exam.options.textSize')} description={t('settings.exam.textSizeHint')}>
        <Segmented<TextSize>
          labelledBy="settings-text-size-label"
          describedBy="settings-text-size-desc"
          options={TEXT_SIZES.map((s) => ({ value: s, label: t(`exam.options.textSizes.${s}`) }))}
          value={display.textSize}
          onChange={(textSize) => change({ textSize })}
        />
      </SettingRow>
      <SettingRow id="settings-contrast" label={t('exam.options.contrast')} description={t('settings.exam.contrastHint')}>
        <Segmented<Contrast>
          labelledBy="settings-contrast-label"
          describedBy="settings-contrast-desc"
          options={CONTRASTS.map((c) => ({ value: c, label: t(`exam.options.contrasts.${c}`) }))}
          value={display.contrast}
          onChange={(contrast) => change({ contrast })}
        />
      </SettingRow>
    </SettingsSection>
  )
}
