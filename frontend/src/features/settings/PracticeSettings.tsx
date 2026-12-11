import { useState } from 'react'
import { GAME_DIFFICULTIES, SPELL_ITEM_COUNTS, type GameDifficulty } from '../../api'
import { Switch } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { readSetting, writeSetting, type AnswerSetting } from '../practice/flashcards/answerModes'
import { useFeedbackSound } from '../practice/flashcards/feedbackSound'
import { readDifficulty, readSpellCount, writeDifficulty, writeSpellCount } from '../practice/practicePrefs'
import { Segmented, SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

const ANSWER_SETTINGS: readonly AnswerSetting[] = ['type', 'arrange', 'choose', 'random']

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Defaults of the practice activities, kept on this device (the practice pages read the same storage keys). */
export function PracticeSettings() {
  const { t } = useT()
  const feedback = useSaveFeedback()
  const sound = useFeedbackSound()
  const [answer, setAnswer] = useState<AnswerSetting>(() => readSetting(storage()))
  const [count, setCount] = useState(readSpellCount)
  const [difficulty, setDifficulty] = useState<GameDifficulty>(readDifficulty)

  return (
    <SettingsSection id="practice" title={t('settings.practice.title')} description={t('settings.practice.description')}>
      <SettingRow id="settings-practice-sound" label={t('settings.practice.sound')} description={t('settings.practice.soundHint')}>
        <Switch
          label={t('settings.practice.sound')}
          checked={sound.enabled}
          onChange={() => {
            sound.toggle()
            feedback.saved()
          }}
        />
      </SettingRow>
      <SettingRow id="settings-practice-answer" label={t('settings.practice.answer')} description={t('settings.practice.answerHint')}>
        <Segmented<AnswerSetting>
          labelledBy="settings-practice-answer-label"
          describedBy="settings-practice-answer-desc"
          options={ANSWER_SETTINGS.map((a) => ({ value: a, label: t(`deckPractice.mode.${a}`) }))}
          value={answer}
          onChange={(next) => {
            setAnswer(next)
            writeSetting(storage(), next)
            feedback.saved()
          }}
        />
      </SettingRow>
      <SettingRow id="settings-practice-count" label={t('settings.practice.spellCount')} description={t('settings.practice.spellCountHint')}>
        <Segmented<number>
          labelledBy="settings-practice-count-label"
          describedBy="settings-practice-count-desc"
          options={SPELL_ITEM_COUNTS.map((n) => ({ value: n as number, label: String(n) }))}
          value={count}
          onChange={(next) => {
            setCount(next)
            if (writeSpellCount(next)) feedback.saved()
          }}
        />
      </SettingRow>
      <SettingRow id="settings-practice-difficulty" label={t('settings.practice.difficulty')} description={t('settings.practice.difficultyHint')}>
        <Segmented<GameDifficulty>
          labelledBy="settings-practice-difficulty-label"
          describedBy="settings-practice-difficulty-desc"
          options={GAME_DIFFICULTIES.map((d) => ({ value: d, label: t(`vocabulary.games.difficultyName.${d}`) }))}
          value={difficulty}
          onChange={(next) => {
            setDifficulty(next)
            if (writeDifficulty(next)) feedback.saved()
          }}
        />
      </SettingRow>
    </SettingsSection>
  )
}
