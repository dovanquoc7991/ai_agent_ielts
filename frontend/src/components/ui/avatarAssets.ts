import portrait01 from '../../assets/onboarding/portraits/portrait-01.png'
import portrait02 from '../../assets/onboarding/portraits/portrait-02.png'
import portrait03 from '../../assets/onboarding/portraits/portrait-03.png'
import portrait04 from '../../assets/onboarding/portraits/portrait-04.png'
import portrait05 from '../../assets/onboarding/portraits/portrait-05.png'
import portrait06 from '../../assets/onboarding/portraits/portrait-06.png'
import portrait07 from '../../assets/onboarding/portraits/portrait-07.png'
import portrait08 from '../../assets/onboarding/portraits/portrait-08.png'
import portrait09 from '../../assets/onboarding/portraits/portrait-09.png'
import portrait10 from '../../assets/onboarding/portraits/portrait-10.png'
import { AVATAR_PRESETS, type AvatarPreset } from '../../api/auth'

export const AVATAR_PRESET_ASSETS: Record<AvatarPreset, string> = {
  'portrait-01': portrait01,
  'portrait-02': portrait02,
  'portrait-03': portrait03,
  'portrait-04': portrait04,
  'portrait-05': portrait05,
  'portrait-06': portrait06,
  'portrait-07': portrait07,
  'portrait-08': portrait08,
  'portrait-09': portrait09,
  'portrait-10': portrait10,
}

export function isAvatarPreset(value: string): value is AvatarPreset {
  return AVATAR_PRESETS.includes(value as AvatarPreset)
}
