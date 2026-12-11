import { useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { DAILY_NEW_CARD_CHOICES, queryKeys, updateVocabSettings, VOCAB_ACCENTS, type VocabAccent, type VocabSettings } from '../../api'
import { Button } from '../../components/ui/Button'
import { Switch } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { useVocabSettings } from '../vocabulary/hooks'
import { SPEECH_RATES } from '../vocabulary/vocabLogic'
import { Segmented, SettingRow, SettingsSection } from './SettingsControls'
import { useSaveFeedback } from './useSaveFeedback'

/**
 * The learner's vocabulary settings (GET/PUT /vocabulary/settings, the same choices as the vocabulary settings dialog).
 * Each change is shown at once in the query cache and the whole settings object is saved. Saves run one at a time: a
 * change made while one is in flight is sent after it, built on the latest choices (never on a refetched copy). A
 * failure restores the settings the server last confirmed. When nothing is pending, every vocabulary query is
 * refreshed. The controls stay disabled until the learner's settings have loaded (never save the defaults over them).
 * Only for admins and onboarded learners (the API requires it): the page hides this section otherwise.
 */
export function VocabularySettings() {
  const { t } = useT()
  const qc = useQueryClient()
  const { settings, data, isError, isFetching, refetch } = useVocabSettings()
  const feedback = useSaveFeedback()
  /** Settings the server last confirmed, and the latest choices while a save is pending (null when idle). */
  const confirmed = useRef<VocabSettings | null>(null)
  const desired = useRef<VocabSettings | null>(null)
  const sending = useRef(false)
  const key = queryKeys.vocab.settings

  const send = () => {
    const body = desired.current
    if (!body) return
    sending.current = true
    updateVocabSettings(body)
      .then((saved) => {
        confirmed.current = saved
        if (desired.current !== body) {
          send()
          return
        }
        sending.current = false
        desired.current = null
        qc.setQueryData(key, saved)
        feedback.saved()
        void qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
      })
      .catch((err: unknown) => {
        sending.current = false
        desired.current = null
        if (confirmed.current) qc.setQueryData(key, confirmed.current)
        feedback.failed(err)
        void qc.invalidateQueries({ queryKey: queryKeys.vocab.all })
      })
  }

  const change = (patch: Partial<VocabSettings>) => {
    const current = desired.current ?? qc.getQueryData<VocabSettings>(key)
    if (!current) return
    if (!desired.current && !sending.current) confirmed.current = current
    // A refetch in flight must not replace the choice shown.
    void qc.cancelQueries({ queryKey: key })
    const next = { ...current, ...patch }
    desired.current = next
    qc.setQueryData(key, next)
    if (!sending.current) send()
  }
  const disabled = !data

  return (
    <SettingsSection id="vocabulary" title={t('settings.vocabulary.title')} description={t('settings.vocabulary.description')}>
      {isError && !data && (
        <div className="settings-row settings-row--alert" role="alert">
          <p>{t('settings.vocabulary.loadFailed')}</p>
          <Button variant="secondary" size="sm" loading={isFetching} onClick={() => void refetch()}>
            {t('common.tryAgain')}
          </Button>
        </div>
      )}
      <SettingRow id="settings-vocab-daily" label={t('vocabulary.settings.daily')} description={t('settings.vocabulary.dailyHint')}>
        <Segmented
          labelledBy="settings-vocab-daily-label"
          describedBy="settings-vocab-daily-desc"
          options={DAILY_NEW_CARD_CHOICES.map((n) => ({ value: n as number, label: String(n) }))}
          value={settings.daily_new_cards}
          onChange={(daily_new_cards) => change({ daily_new_cards })}
          disabled={disabled}
        />
      </SettingRow>
      <SettingRow id="settings-vocab-accent" label={t('vocabulary.settings.accent')} description={t('settings.vocabulary.accentHint')}>
        <Segmented<VocabAccent>
          labelledBy="settings-vocab-accent-label"
          describedBy="settings-vocab-accent-desc"
          options={VOCAB_ACCENTS.map((a) => ({ value: a, label: t(`vocabulary.settings.accents.${a}`) }))}
          value={settings.accent}
          onChange={(accent) => change({ accent })}
          disabled={disabled}
        />
      </SettingRow>
      <SettingRow id="settings-vocab-show-vi" label={t('vocabulary.settings.showVi')} description={t('settings.vocabulary.showViHint')}>
        <Switch label={t('vocabulary.settings.showVi')} checked={settings.show_vi} disabled={disabled} onChange={(show_vi) => change({ show_vi })} />
      </SettingRow>
      <SettingRow id="settings-vocab-sound" label={t('vocabulary.settings.sound')} description={t('settings.vocabulary.soundHint')}>
        <Switch label={t('vocabulary.settings.sound')} checked={settings.sound} disabled={disabled} onChange={(sound) => change({ sound })} />
      </SettingRow>
      <SettingRow id="settings-vocab-rate" label={t('vocabulary.settings.rate')} description={t('settings.vocabulary.rateHint')}>
        <span className="settings-select-wrap">
          <select
            className="field__input field__select settings-select"
            aria-labelledby="settings-vocab-rate-label"
            aria-describedby="settings-vocab-rate-desc"
            value={String(settings.speech_rate)}
            disabled={disabled}
            onChange={(e) => change({ speech_rate: Number(e.target.value) })}
          >
            {SPEECH_RATES.map((r) => (
              <option key={r} value={String(r)}>{`${r}x`}</option>
            ))}
          </select>
          <span className="field__chevron" aria-hidden="true" />
        </span>
      </SettingRow>
    </SettingsSection>
  )
}
