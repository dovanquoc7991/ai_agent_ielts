/* Whether rewards (XP, level, quests, medals) pop up, chosen on the Settings page and kept in this browser. */
export const REWARD_POPUPS_KEY = 'rewards.popups'

export function readRewardPopups(): boolean {
  try {
    return window.localStorage.getItem(REWARD_POPUPS_KEY) !== 'off'
  } catch {
    return true
  }
}

/** False when the store is blocked or full: the choice is then not remembered. */
export function writeRewardPopups(on: boolean): boolean {
  try {
    window.localStorage.setItem(REWARD_POPUPS_KEY, on ? 'on' : 'off')
    return true
  } catch {
    return false
  }
}
