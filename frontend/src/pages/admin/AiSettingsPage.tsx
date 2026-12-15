import { useState, type FormEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  getAiSettings,
  testAiSettings,
  updateAiSettings,
  type AdminAiSettings,
  type AiNumberField,
  type AiProvider,
  type AiProviderId,
  type AiProviderUpdate,
  type AiSettingsUpdate,
  type AiTestErrorCode,
} from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { Select, Switch, TextField } from '../../components/ui/fields'
import { adminKeys } from '../../features/admin/keys'
import { AdminPageHeader, AdminSeo, FormAlert } from '../../features/admin/ui'
import { fieldErrors, useAdminMutation } from '../../features/admin/useAdminMutation'
import { LoadError } from '../../features/exams/shared'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import '../pages.css'

/** The numeric settings and the ranges the server accepts (shown in the hint and checked before sending). */
const NUMBERS = [
  { key: 'monthly_user_limit', min: 0, max: 100_000 },
  { key: 'monthly_global_cap', min: 0, max: 10_000_000 },
  { key: 'rate_per_minute', min: 1, max: 600 },
  { key: 'timeout', min: 5, max: 80 },
  { key: 'connect_timeout', min: 1, max: 30 },
] as const satisfies readonly { key: AiNumberField; min: number; max: number }[]

const PROVIDER_IDS: readonly AiProviderId[] = ['gemini', 'openai', 'anthropic', 'openai_compatible']
const MODEL_MAX = 100
const BASE_URL_MAX = 255
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,256}$/
const TEST_ERROR_KEY: Record<AiTestErrorCode, MessageKey> = {
  provider_not_configured: 'adminAi.test.provider_not_configured',
  provider_timeout: 'adminAi.test.provider_timeout',
  provider_rate_limited: 'adminAi.test.provider_rate_limited',
  provider_unavailable: 'adminAi.test.provider_unavailable',
  provider_rejected: 'adminAi.test.provider_rejected',
}

interface ProviderValues {
  model: string
  base_url: string
}
interface Values {
  enabled: boolean
  active_provider: string
  /** '' means no fallback. */
  fallback_provider: string
  numbers: Record<AiNumberField, string>
  providers: Partial<Record<AiProviderId, ProviderValues>>
}
type TestResult = { provider: string; ok: boolean; error_code: AiTestErrorCode | null }

const valuesOf = (s: AdminAiSettings): Values => ({
  enabled: s.enabled,
  active_provider: s.active_provider,
  fallback_provider: s.fallback_provider ?? '',
  numbers: {
    monthly_user_limit: String(s.monthly_user_limit),
    monthly_global_cap: String(s.monthly_global_cap),
    rate_per_minute: String(s.rate_per_minute),
    timeout: String(s.timeout),
    connect_timeout: String(s.connect_timeout),
  },
  providers: Object.fromEntries(PROVIDER_IDS.flatMap((id) => (s.providers[id] ? [[id, { model: s.providers[id].model, base_url: s.providers[id].base_url ?? '' }]] : []))),
})

/** "Using the default" or "Custom value" with a reset to the default, under every field. */
function Origin({ overridden, busy, onReset }: { overridden: boolean; busy: boolean; onReset: () => void }): ReactNode {
  const { t } = useT()
  return (
    <p className="adm-note adm-ai__origin">
      {overridden ? (
        <>
          <Badge tone="info">{t('adminAi.custom')}</Badge>{' '}
          <Button type="button" variant="link" size="sm" disabled={busy} onClick={onReset}>
            {t('adminAi.reset')}
          </Button>
        </>
      ) : (
        <Badge tone="neutral">{t('adminAi.usingDefault')}</Badge>
      )}
    </p>
  )
}

function AiSettingsForm({ settings }: { settings: AdminAiSettings }) {
  const { t } = useT()
  const base = valuesOf(settings)
  const [values, setValues] = useState<Values>(base)
  const [apiKeys, setApiKeys] = useState<Partial<Record<AiProviderId, string>>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [clearTarget, setClearTarget] = useState<AiProviderId | null>(null)
  const [testResult, setTestResult] = useState<TestResult | null>(null)

  const clearError = (key: string) => setErrors((cur) => ({ ...cur, [key]: '' }))
  const setTop = (patch: Partial<Omit<Values, 'numbers' | 'providers'>>, errorKey: string) => {
    setValues((cur) => ({ ...cur, ...patch }))
    clearError(errorKey)
  }
  const setNumber = (key: AiNumberField, value: string) => {
    setValues((cur) => ({ ...cur, numbers: { ...cur.numbers, [key]: value } }))
    clearError(key)
  }
  const setProvider = (id: AiProviderId, field: keyof ProviderValues, value: string) => {
    setValues((cur) => ({ ...cur, providers: { ...cur.providers, [id]: { ...(cur.providers[id] as ProviderValues), [field]: value } } }))
    clearError(`providers.${id}.${field}`)
  }

  const providerIds = PROVIDER_IDS.filter((id) => settings.providers[id])
  const providerChanges = (id: AiProviderId) => (['model', 'base_url'] as const).filter((f) => values.providers[id]?.[f] !== base.providers[id]?.[f])
  const topChanged = values.enabled !== base.enabled || values.active_provider !== base.active_provider || values.fallback_provider !== base.fallback_provider
  const dirty =
    topChanged ||
    NUMBERS.some((n) => values.numbers[n.key] !== base.numbers[n.key]) ||
    providerIds.some((id) => providerChanges(id).length > 0) ||
    providerIds.some((id) => (apiKeys[id] ?? '') !== '')

  const save = useAdminMutation((body: AiSettingsUpdate) => updateAiSettings(body), {
    success: t('adminAi.saved'),
    onSuccess: () => {
      setApiKeys({})
      setErrors({})
      setFormError(null)
      setTestResult(null)
      setClearTarget(null)
    },
    onError: (err) => {
      setClearTarget(null)
      setErrors(fieldErrors(err))
      setFormError(t('adminAi.saveFailed'))
    },
  })
  const test = useAdminMutation((provider: AiProvider) => testAiSettings(provider), { onSuccess: (r) => setTestResult(r) })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    const body: AiSettingsUpdate = {}
    if (values.enabled !== base.enabled) body.enabled = values.enabled
    if (values.active_provider !== base.active_provider) body.active_provider = values.active_provider as AiProvider
    if (values.fallback_provider !== base.fallback_provider) body.fallback_provider = values.fallback_provider === '' ? null : (values.fallback_provider as AiProviderId)
    if (values.fallback_provider !== '' && values.fallback_provider === values.active_provider) next.fallback_provider = t('adminAi.fallbackSame')

    for (const { key, min, max } of NUMBERS) {
      if (values.numbers[key] === base.numbers[key]) continue
      const n = Number(values.numbers[key])
      if (values.numbers[key].trim() === '' || !Number.isInteger(n) || n < min || n > max) next[key] = t('adminAi.rangeError', { min, max })
      else body[key] = n
    }

    const providers: Partial<Record<AiProviderId, AiProviderUpdate>> = {}
    for (const id of providerIds) {
      const update: AiProviderUpdate = {}
      const model = (values.providers[id]?.model ?? '').trim()
      const baseUrl = (values.providers[id]?.base_url ?? '').trim()
      if (providerChanges(id).includes('model')) {
        if (model.length > MODEL_MAX) next[`providers.${id}.model`] = t('adminAi.modelTooLong', { max: MODEL_MAX })
        else update.model = model === '' ? null : model
      }
      if (providerChanges(id).includes('base_url')) {
        if (baseUrl.length > BASE_URL_MAX) next[`providers.${id}.base_url`] = t('adminAi.baseUrlTooLong', { max: BASE_URL_MAX })
        else update.base_url = baseUrl === '' ? null : baseUrl
      }
      const key = (apiKeys[id] ?? '').trim()
      if (key !== '') {
        if (!KEY_PATTERN.test(key)) next[`providers.${id}.api_key`] = t('adminAi.keyInvalid')
        else update.api_key = key
      }
      if (Object.keys(update).length > 0) providers[id] = update
    }
    if (Object.keys(providers).length > 0) body.providers = providers

    const needsUrl = values.active_provider === 'openai_compatible' || values.fallback_provider === 'openai_compatible'
    if (needsUrl && settings.providers.openai_compatible && (values.providers.openai_compatible?.base_url ?? '').trim() === '') {
      next['providers.openai_compatible.base_url'] = t('adminAi.baseUrlRequired')
    }

    setErrors(next)
    if (Object.keys(next).length > 0) return
    setFormError(null)
    save.mutate(body)
  }

  const busy = save.isPending
  const resetTop = (field: 'enabled' | 'active_provider' | 'fallback_provider' | AiNumberField) => save.mutate({ [field]: null })
  const resetProvider = (id: AiProviderId, field: 'model' | 'base_url') => save.mutate({ providers: { [id]: { [field]: null } } })
  const topOrigin = (field: 'enabled' | 'active_provider' | 'fallback_provider' | AiNumberField) => (
    <Origin overridden={settings.overridden[field] === true} busy={busy} onReset={() => resetTop(field)} />
  )

  const activeInfo = settings.providers[values.active_provider as AiProviderId]
  const fallbackOptions = [{ value: '', label: t('adminAi.fallbackNone') }, ...providerIds.map((id) => ({ value: id, label: settings.providers[id]?.label ?? id }))]
  const clearLabel = clearTarget ? (settings.providers[clearTarget]?.label ?? clearTarget) : ''

  return (
    <form onSubmit={submit} noValidate className="stack">
      <FormAlert message={formError} />

      <Card as="section" padding="lg" aria-labelledby="adm-ai-active" className="stack">
        <h2 id="adm-ai-active">{t('adminAi.activeTitle')}</h2>
        <div>
          <Select
            label={t('adminAi.provider')}
            value={values.active_provider}
            error={errors.active_provider || undefined}
            onChange={(e) => setTop({ active_provider: e.target.value }, 'active_provider')}
            options={settings.provider_options.map((p) => ({ value: p.id, label: p.label }))}
          />
          {topOrigin('active_provider')}
        </div>
        {activeInfo && (
          <div>
            <TextField
              label={t('adminAi.activeModel')}
              hint={t('adminAi.modelHint', { max: MODEL_MAX })}
              list={`adm-ai-models-${values.active_provider}`}
              value={values.providers[values.active_provider as AiProviderId]?.model ?? ''}
              error={errors[`providers.${values.active_provider}.model`] || undefined}
              onChange={(e) => setProvider(values.active_provider as AiProviderId, 'model', e.target.value)}
            />
          </div>
        )}
        <div>
          <Select
            label={t('adminAi.fallbackProvider')}
            hint={t('adminAi.fallbackHint')}
            value={values.fallback_provider}
            error={errors.fallback_provider || undefined}
            onChange={(e) => setTop({ fallback_provider: e.target.value }, 'fallback_provider')}
            options={fallbackOptions}
          />
          {topOrigin('fallback_provider')}
        </div>
      </Card>

      {providerIds.map((id) => {
        const info = settings.providers[id]
        const vals = values.providers[id]
        if (!info || !vals) return null
        const over = settings.overridden.providers?.[id]
        const result = testResult?.provider === id ? testResult : null
        const showUrl = info.base_url_required || info.base_url !== null || vals.base_url !== ''
        return (
          <Card key={id} as="section" padding="lg" aria-labelledby={`adm-ai-p-${id}`} className="stack">
            <h2 id={`adm-ai-p-${id}`}>{info.label}</h2>
            <p>
              {info.key_set ? (
                <>
                  <Badge tone="success">{t('adminAi.keySet')}</Badge> <span className="adm-code">{info.key_hint}</span>
                </>
              ) : (
                <Badge tone="warning">{t('adminAi.keyNotSet')}</Badge>
              )}
            </p>
            <TextField
              type="password"
              autoComplete="new-password"
              label={t('adminAi.keyNew')}
              hint={t('adminAi.keyHint')}
              value={apiKeys[id] ?? ''}
              error={errors[`providers.${id}.api_key`] || undefined}
              onChange={(e) => {
                setApiKeys((cur) => ({ ...cur, [id]: e.target.value }))
                clearError(`providers.${id}.api_key`)
              }}
            />
            {info.key_set && over?.api_key === true && (
              <div>
                <Button type="button" variant="danger" disabled={busy} onClick={() => setClearTarget(id)}>
                  {t('adminAi.keyClear')}
                </Button>
              </div>
            )}
            <div>
              <TextField
                label={t('adminAi.model')}
                hint={t('adminAi.modelHint', { max: MODEL_MAX })}
                list={`adm-ai-models-${id}`}
                value={vals.model}
                error={errors[`providers.${id}.model`] || undefined}
                onChange={(e) => setProvider(id, 'model', e.target.value)}
              />
              <datalist id={`adm-ai-models-${id}`}>
                {info.suggested_models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <Origin overridden={over?.model === true} busy={busy} onReset={() => resetProvider(id, 'model')} />
            </div>
            {showUrl && (
              <div>
                <TextField
                  type="url"
                  label={t('adminAi.baseUrl')}
                  hint={t(info.base_url_required ? 'adminAi.baseUrlHintRequired' : 'adminAi.baseUrlHint')}
                  required={info.base_url_required}
                  value={vals.base_url}
                  error={errors[`providers.${id}.base_url`] || undefined}
                  onChange={(e) => setProvider(id, 'base_url', e.target.value)}
                />
                <Origin overridden={over?.base_url === true} busy={busy} onReset={() => resetProvider(id, 'base_url')} />
              </div>
            )}
            <div className="adm-ai__actions">
              <Button type="button" variant="secondary" loading={test.isPending && test.variables === id} disabled={dirty || test.isPending} onClick={() => test.mutate(id)}>
                {t('adminAi.testAction')}
              </Button>
              {dirty && <span className="adm-note">{t('adminAi.saveFirst')}</span>}
            </div>
            {result && (
              <Alert tone={result.ok ? 'success' : 'error'} role="status">
                {result.ok ? t('adminAi.test.ok') : t(result.error_code ? TEST_ERROR_KEY[result.error_code] : 'adminAi.test.unknown')}
              </Alert>
            )}
          </Card>
        )
      })}

      <Card as="section" padding="lg" aria-labelledby="adm-ai-general" className="stack">
        <h2 id="adm-ai-general">{t('adminAi.general')}</h2>
        <div>
          <Switch label={t('adminAi.enabled')} checked={values.enabled} onChange={(v) => setTop({ enabled: v }, 'enabled')} />
          {topOrigin('enabled')}
        </div>
        {NUMBERS.map((n) => (
          <div key={n.key}>
            <TextField
              type="number"
              inputMode="numeric"
              min={n.min}
              max={n.max}
              step={1}
              label={t(`adminAi.fields.${n.key}`)}
              hint={t('adminAi.range', { min: n.min, max: n.max })}
              value={values.numbers[n.key]}
              error={errors[n.key] || undefined}
              onChange={(e) => setNumber(n.key, e.target.value)}
            />
            {topOrigin(n.key)}
          </div>
        ))}
      </Card>

      <div className="adm-ai__actions">
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!dirty || save.throttle.locked}>
          {t('adminAi.save')}
        </Button>
      </div>

      <ConfirmDialog
        open={clearTarget !== null}
        destructive
        title={t('adminAi.clearTitle', { provider: clearLabel })}
        description={t('adminAi.clearText')}
        confirmLabel={t('adminAi.keyClear')}
        cancelLabel={t('common.cancel')}
        loading={save.isPending}
        onConfirm={() => clearTarget && save.mutate({ providers: { [clearTarget]: { clear_api_key: true } } })}
        onCancel={() => setClearTarget(null)}
      />
    </form>
  )
}

/** ADMIN-only AI configuration (Writing evaluation): runtime overrides of the .env defaults, one card per provider with a write-only key. */
export default function AdminAiSettingsPage() {
  const { t } = useT()
  const query = useQuery({ queryKey: [...adminKeys.all, 'ai-settings'], queryFn: ({ signal }) => getAiSettings(signal) })
  return (
    <div className="stack">
      <AdminSeo title={t('adminAi.title')} />
      <AdminPageHeader title={t('adminAi.title')} description={t('adminAi.description')} />
      {query.isPending ? (
        <div className="stack" role="status">
          <span className="visually-hidden">{t('common.loading')}</span>
          <Skeleton variant="card" />
        </div>
      ) : query.isError || !query.data ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        // Remounted with the saved values after every save, so the form always starts from what the server holds.
        <AiSettingsForm key={JSON.stringify(query.data)} settings={query.data} />
      )}
    </div>
  )
}
