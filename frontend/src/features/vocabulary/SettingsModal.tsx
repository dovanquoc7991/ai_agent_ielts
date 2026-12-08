import { useState, type FormEvent } from 'react'
import {
  DAILY_NEW_CARD_CHOICES,
  updateVocabSettings,
  VOCAB_ACCENTS,
  type VocabAccent,
  type VocabSettings,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Select, Switch } from '../../components/ui/fields'
import { useToast } from '../../components/ui'
import { useT } from '../../i18n/i18nContext'
import { useVocabMutation, useVocabSettings } from './hooks'

const RATES = Array.from({ length: 11 }, (_, i) => (5 + i) / 10)

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings } = useVocabSettings()
  if (!open) return null
  return <SettingsForm initial={settings} onClose={onClose} />
}

function SettingsForm({ initial, onClose }: { initial: VocabSettings; onClose: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const [v, setV] = useState<VocabSettings>(initial)
  const [failed, setFailed] = useState(false)
  const save = useVocabMutation((body: VocabSettings) => updateVocabSettings(body))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setFailed(false)
    save.mutate(v, {
      onSuccess: () => {
        toast.success(t('vocabulary.settings.saved'))
        onClose()
      },
      onError: () => setFailed(true),
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('vocabulary.settings.title')}
      description={t('vocabulary.settings.note')}
      size="sm"
      dismissible={!save.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="vocab-settings-form" loading={save.isPending}>
            {t('vocabulary.settings.save')}
          </Button>
        </>
      }
    >
      <form id="vocab-settings-form" className="vocab-form" onSubmit={submit} noValidate>
        {failed && <Alert tone="error">{t('vocabulary.settings.failed')}</Alert>}
        <Select
          label={t('vocabulary.settings.daily')}
          value={String(v.daily_new_cards)}
          options={DAILY_NEW_CARD_CHOICES.map((n) => ({ value: String(n), label: String(n) }))}
          onChange={(e) => setV({ ...v, daily_new_cards: Number(e.target.value) })}
        />
        <Select
          label={t('vocabulary.settings.accent')}
          value={v.accent}
          options={VOCAB_ACCENTS.map((a) => ({ value: a, label: t(`vocabulary.settings.accents.${a}` as const) }))}
          onChange={(e) => setV({ ...v, accent: e.target.value as VocabAccent })}
        />
        <Select
          label={t('vocabulary.settings.rate')}
          value={String(v.speech_rate)}
          options={RATES.map((r) => ({ value: String(r), label: `${r}x` }))}
          onChange={(e) => setV({ ...v, speech_rate: Number(e.target.value) })}
        />
        <Switch label={t('vocabulary.settings.showVi')} checked={v.show_vi} onChange={(c) => setV({ ...v, show_vi: c })} />
        <Switch label={t('vocabulary.settings.sound')} checked={v.sound} onChange={(c) => setV({ ...v, sound: c })} />
      </form>
    </Modal>
  )
}
